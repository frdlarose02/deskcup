"""Cliente mínimo del API de Pey y verificación de sus webhooks (Standard Webhooks)."""
import base64
import binascii
import hashlib
import hmac
import json
import time
import urllib.error
import urllib.parse
import urllib.request

from . import config

TOLERANCIA_SEG = 300


class ErrorPey(Exception):
    pass


class FirmaInvalida(Exception):
    pass


def _pedir(metodo, ruta, cuerpo=None):
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    peticion = urllib.request.Request(
        config.PEY_URL + ruta,
        data=datos,
        method=metodo,
        headers={
            "Authorization": "Bearer " + config.secreto("pey-api-key"),
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "deskcup/1.0",
        },
    )
    try:
        with urllib.request.urlopen(peticion, timeout=12) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        # El cuerpo del error trae tipo y requestId; nunca la llave.
        detalle = e.read(500).decode("utf-8", "replace")
        raise ErrorPey(f"HTTP {e.code}: {detalle}") from None
    except (OSError, ValueError) as e:
        raise ErrorPey(type(e).__name__) from None


def crear_qr(centavos, concepto, expiracion, num_ref, reserva_id, cuenta=None):
    """`cuenta` es el bankAccountId de la cafetería: el dinero llega directo a ella."""
    cuerpo = {
        "amount": centavos / 100,
        "concept": concepto[:40],
        "expiration": expiracion,
        "numRef": num_ref,
        "metadata": {"reservaId": reserva_id},
    }
    if cuenta:
        cuerpo["bankAccountId"] = cuenta
    r = _pedir("POST", "/codi/qr", cuerpo)
    if not r.get("id") or not r.get("qrString"):
        raise ErrorPey("respuesta sin id o qrString")
    return r["id"], r["qrString"]


def pagos_de_qr(qr_id):
    r = _pedir("GET", "/transaction/codi/qr/" + urllib.parse.quote(qr_id, safe=""))
    return [t for t in r.get("items", []) if t.get("status") == "PAID"]


def verificar_firma(cuerpo, encabezados, secreto, ahora=None):
    """Lanza FirmaInvalida si el webhook no viene de Pey o es viejo."""
    ident = encabezados.get("webhook-id")
    marca = encabezados.get("webhook-timestamp")
    firmas = encabezados.get("webhook-signature")
    if not (ident and marca and firmas):
        raise FirmaInvalida("faltan encabezados")
    try:
        momento = int(marca)
    except ValueError:
        raise FirmaInvalida("marca de tiempo inválida") from None
    if abs((ahora or time.time()) - momento) > TOLERANCIA_SEG:
        raise FirmaInvalida("marca de tiempo fuera de rango")
    limpio = secreto[len("whsec_"):] if secreto.startswith("whsec_") else secreto
    try:
        clave = base64.b64decode(limpio)
    except binascii.Error:
        raise FirmaInvalida("secreto mal configurado") from None
    esperado = base64.b64encode(
        hmac.new(clave, f"{ident}.{marca}.{cuerpo}".encode(), hashlib.sha256).digest()
    )
    for firma in firmas.split():
        version, _, valor = firma.partition(",")
        if version == "v1" and hmac.compare_digest(valor.encode(), esperado):
            return
    raise FirmaInvalida("la firma no coincide")
