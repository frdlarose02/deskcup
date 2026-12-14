"""Deskcup en local: las Lambdas reales contra DynamoDB, SSM y Pey simulados.

SOLO PARA DESARROLLO. Nada de esta carpeta se despliega: en producción los cobros
salen siempre del API de Pey. Uso: .venv/bin/python dev/servidor.py
  http://localhost:4180         la aplicación
  http://localhost:4180/banco   el "banco" de mentira para pagar los QR
Clave del personal en local: demo-local
"""
import base64
import hashlib
import hmac
import html
import json
import mimetypes
import os
import pathlib
import re
import secrets
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, parse_qsl, unquote, urlsplit

PUERTO, PUERTO_PEY = 4180, 4181
RAIZ = pathlib.Path(__file__).resolve().parents[1]
WEB = RAIZ / "web"
sys.path[:0] = [str(RAIZ / "backend")]
os.environ.update(
    AWS_DEFAULT_REGION="us-east-1", AWS_ACCESS_KEY_ID="local", AWS_SECRET_ACCESS_KEY="local",
    TABLA="deskcup", DEMO_CENTAVOS="1", PEY_URL=f"http://127.0.0.1:{PUERTO_PEY}",
)
os.environ.pop("AWS_PROFILE", None)

import boto3  # noqa: E402
from moto import mock_aws  # noqa: E402

import tabla  # noqa: E402
from deskcup import handlers  # noqa: E402

CLAVE_WEBHOOK = secrets.token_bytes(24)
RUTAS = [(ruta, funcion) for funcion, rutas in {
    handlers.consultar: ["GET /cafeterias", "GET /disponibilidad", "GET /cafeterias/{cafe}/dia", "GET /socios/{socio}"],
    handlers.reservar: ["POST /reservas", "GET /reservas/{id}", "POST /reservas/{id}/extender"],
    handlers.webhook: ["POST /webhooks/pey"],
    handlers.barra: ["POST /cafeterias/{cafe}/barra/" + x for x in ("validar", "cafe", "premio")],
    handlers.cafeteria: ["GET /cafeterias/{cafe}/resumen", "POST /cafeterias/{cafe}/revisiones/{tx}/resolver",
                         "POST /cafeterias/{cafe}/reservas/{id}/verificar"],
}.items() for ruta in rutas]
cobros, candado = {}, threading.Lock()


class Base(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def cuerpo(self):
        return self.rfile.read(int(self.headers.get("content-length") or 0)).decode()

    def enviar(self, codigo, datos, tipo="application/json", extra=None):
        datos = datos if isinstance(datos, bytes) else datos.encode()
        self.send_response(codigo)
        for k, v in {"content-type": tipo, "content-length": len(datos), "cache-control": "no-store",
                     "access-control-allow-origin": "*",
                     "access-control-allow-headers": "content-type,x-clave-operador", **(extra or {})}.items():
            self.send_header(k, str(v))
        self.end_headers()
        self.wfile.write(datos)


class PeyFalso(Base):
    def do_POST(self):
        d = json.loads(self.cuerpo())
        assert 360 <= d["expiration"] and re.fullmatch(r"[0-9]{1,7}", d["numRef"]) and len(d["concept"]) <= 40
        ident = secrets.token_hex(5)
        cobros[ident] = dict(d, id=ident, creado=time.time(), pagos=[])
        relleno = base64.b64encode(secrets.token_bytes(240)).decode()
        texto = json.dumps({"TYP": 20, "v": {"DEV": "SIMULADO/0"}, "ic": {"IDC": ident, "SER": 1, "ENC": relleno}})
        self.enviar(201, json.dumps({"id": ident, "qrString": texto}))

    def do_GET(self):
        ident = self.path.rsplit("/", 1)[-1]
        self.enviar(200, json.dumps({"items": cobros[ident]["pagos"], "nextToken": None}))


def pagar(ident, monto, avisar=True):
    c = cobros[ident]
    tx = {"id": "TX" + secrets.token_hex(12).upper(), "status": "PAID", "amount": monto, "datePaid": int(time.time())}
    c["pagos"].insert(0, tx)
    if not avisar:
        return
    cuerpo = json.dumps({
        "type": "codi.qr.payment_received", "amount": monto, "apiKeyId": "local", "codiQrId": ident,
        "concept": c["concept"], "datePaid": tx["datePaid"], "numRef": c["numRef"], "transactionId": tx["id"],
        "metadata": {"clabe": "000000000000000000", "externalMetadata": c["metadata"]},
    })
    aviso, marca = "msg_" + secrets.token_hex(8), str(int(time.time()))
    firma = base64.b64encode(hmac.new(CLAVE_WEBHOOK, f"{aviso}.{marca}.{cuerpo}".encode(), hashlib.sha256).digest()).decode()
    urllib.request.urlopen(urllib.request.Request(
        f"http://127.0.0.1:{PUERTO}/api/webhooks/pey", cuerpo.encode(),
        {"content-type": "application/json", "webhook-id": aviso, "webhook-timestamp": marca,
         "webhook-signature": "v1," + firma})).read()


class App(Base):
    def do_OPTIONS(self):
        self.enviar(204, b"")

    def do_GET(self):
        self.atender("GET")

    def do_POST(self):
        self.atender("POST")

    def atender(self, metodo):
        url = urlsplit(self.path)
        if url.path.startswith("/api/"):
            return self.api(metodo, url)
        if url.path == "/banco":
            return self.banco(metodo)
        if url.path == "/config.json":
            return self.enviar(200, json.dumps({"api": f"http://localhost:{PUERTO}/api"}))
        archivo = (WEB / (unquote(url.path).lstrip("/") or "index.html")).resolve()
        if WEB not in archivo.parents or not archivo.is_file():
            return self.enviar(404, "No existe", "text/plain")
        tipo = "text/javascript" if archivo.suffix in (".js", ".mjs") else mimetypes.guess_type(archivo.name)[0]
        self.enviar(200, archivo.read_bytes(), tipo or "application/octet-stream")

    def api(self, metodo, url):
        cuerpo = self.cuerpo()
        for clave, funcion in RUTAS:
            verbo, patron = clave.split(" ")
            m = verbo == metodo and re.fullmatch(re.sub(r"\{(\w+)\}", r"(?P<\1>[^/]+)", patron), url.path[4:])
            if not m:
                continue
            evento = {
                "version": "2.0", "routeKey": clave, "body": cuerpo, "isBase64Encoded": False,
                "headers": {k.lower(): v for k, v in self.headers.items()},
                "pathParameters": {k: unquote(v) for k, v in m.groupdict().items()},
                "queryStringParameters": dict(parse_qsl(url.query)) or None,
                "requestContext": {"http": {"sourceIp": self.client_address[0]}},
            }
            with candado:
                r = funcion(evento)
            return self.enviar(r["statusCode"], r["body"], extra=r["headers"])
        self.enviar(404, '{"message":"Not Found"}')

    def banco(self, metodo):
        if metodo == "POST":
            d = parse_qs(self.cuerpo())
            ident, modo = d["id"][0], d["modo"][0]
            justo = cobros[ident]["amount"]
            pagar(ident, justo + 1 if modo == "otro" else justo, avisar=modo != "callado")
            return self.enviar(303, b"", extra={"location": "/banco"})
        filas = "".join(
            f"<form method=post><b>{html.escape(c['concept'])}</b> ${c['amount']:.2f} · ref {c['numRef']} · pagos: {len(c['pagos'])}"
            f"<input type=hidden name=id value={i}><br><button name=modo value=bien>Pagar</button> "
            f"<button name=modo value=otro>Pagar otro monto</button> "
            f"<button name=modo value=callado>Pagar sin avisar</button></form><hr>"
            for i, c in reversed(list(cobros.items())))
        self.enviar(200, "<!doctype html><meta charset=utf-8><title>Banco simulado</title>"
                    "<body style='font:16px system-ui;max-width:640px;margin:40px auto'>"
                    f"<h1>Banco simulado (solo desarrollo)</h1>{filas or 'No hay cobros.'}", "text/html; charset=utf-8")


if __name__ == "__main__":
    with mock_aws():
        tabla.crear()
        ssm = boto3.client("ssm")
        for nombre, valor in {
            "pey-api-key": "local", "secreto-pases": secrets.token_hex(16), "clave-operador": "demo-local",
            "pey-webhook-secret": "whsec_" + base64.b64encode(CLAVE_WEBHOOK).decode(),
        }.items():
            ssm.put_parameter(Name=f"/deskcup/{nombre}", Value=valor, Type="SecureString")
        threading.Thread(target=ThreadingHTTPServer(("127.0.0.1", PUERTO_PEY), PeyFalso).serve_forever, daemon=True).start()
        print(f"Deskcup en http://localhost:{PUERTO}", flush=True)
        ThreadingHTTPServer(("127.0.0.1", PUERTO), App).serve_forever()
