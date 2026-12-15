"""Entradas de Lambda para API Gateway (HTTP API, formato 2.0)."""
import base64
import functools
import hmac
import json
from datetime import datetime
from decimal import Decimal

from . import config, pey, reservas
from .reservas import Rechazo


def _numero(valor):
    if isinstance(valor, Decimal):
        return int(valor)
    raise TypeError(type(valor).__name__)


def _responder(codigo, cuerpo):
    return {
        "statusCode": codigo,
        "headers": {"content-type": "application/json; charset=utf-8", "cache-control": "no-store"},
        "body": json.dumps(cuerpo, default=_numero, ensure_ascii=False),
    }


def _cuerpo_crudo(evento):
    cuerpo = evento.get("body") or ""
    return base64.b64decode(cuerpo).decode("utf-8") if evento.get("isBase64Encoded") else cuerpo


def _json(evento):
    try:
        datos = json.loads(_cuerpo_crudo(evento) or "{}")
    except ValueError:
        datos = None
    if not isinstance(datos, dict):
        raise Rechazo(400, "La petición no es válida.")
    return datos


def _ip(evento):
    return evento.get("requestContext", {}).get("http", {}).get("sourceIp")


def ruta(funcion):
    @functools.wraps(funcion)
    def envoltura(evento, contexto=None):
        try:
            return _responder(200, funcion(evento))
        except Rechazo as e:
            return _responder(e.codigo, {"error": e.mensaje})
        except Exception as e:  # sin detalles internos hacia afuera
            print(f"error no controlado ruta={evento.get('routeKey')} tipo={type(e).__name__} {e}")
            return _responder(500, {"error": "Algo falló de nuestro lado. Intenta de nuevo."})
    return envoltura


def _consulta(evento, nombre):
    return (evento.get("queryStringParameters") or {}).get(nombre)


def _entero(texto):
    return int(texto) if str(texto or "").isdecimal() else None


@ruta
def consultar(evento):
    clave = evento["routeKey"]
    if clave == "GET /cafeterias":
        return reservas.catalogo()
    if clave == "GET /disponibilidad":
        return reservas.disponibilidad(_entero(_consulta(evento, "desde")), _entero(_consulta(evento, "horas")),
                                       _consulta(evento, "sugerir"))
    if clave == "GET /socios/{socio}":
        return reservas.tarjeta(evento["pathParameters"]["socio"])
    return reservas.dia(evento["pathParameters"]["cafe"], _consulta(evento, "fecha"))


@ruta
def reservar(evento):
    clave = evento["routeKey"]
    if clave == "POST /reservas":
        d = _json(evento)
        r = reservas.apartar(d.get("cafe"), d.get("mesa"), d.get("desde"), d.get("horas"), d.get("nombre"),
                             d.get("panel"), d.get("socio"), d.get("premio"), _ip(evento))
        # La llave de la tarjeta se entrega una sola vez, a quien reserva.
        return dict(reservas.vista(r), socio=r["socio"])
    if clave == "POST /reservas/{id}/extender":
        return reservas.vista(reservas.extender(evento["pathParameters"]["id"], _ip(evento)))
    return reservas.vista(reservas.obtener(evento["pathParameters"]["id"]))


@ruta
def webhook(evento):
    cuerpo = _cuerpo_crudo(evento)
    encabezados = {k.lower(): v for k, v in (evento.get("headers") or {}).items()}
    try:
        pey.verificar_firma(cuerpo, encabezados, config.secreto("pey-webhook-secret"))
    except pey.FirmaInvalida as e:
        print(f"webhook rechazado: {e}")
        raise Rechazo(401, "Firma inválida.") from None
    d = json.loads(cuerpo)
    if d.get("type") != "codi.qr.payment_received":
        return {"resultado": "ignorado"}
    # El evento trae la CLABE de quien paga: a propósito no se guarda ni se registra.
    externo = ((d.get("metadata") or {}).get("externalMetadata") or {}).get("reservaId")
    resultado = reservas.registrar_pago(
        d["transactionId"], d["codiQrId"], reservas.a_centavos(d["amount"]), int(d["datePaid"]), externo)
    print(f"webhook tx={d['transactionId']} resultado={resultado}")
    return {"resultado": resultado}


def _autorizar(evento):
    encabezados = {k.lower(): v for k, v in (evento.get("headers") or {}).items()}
    cafe = evento["pathParameters"]["cafe"]
    return cafe, reservas.autorizar(cafe, encabezados.get("x-clave-operador", ""))


@ruta
def barra(evento):
    cafe, _ = _autorizar(evento)
    d = _json(evento)
    clave = evento["routeKey"]
    if clave == "POST /cafeterias/{cafe}/barra/cafe":
        return reservas.servir_cafe(d.get("pase"), cafe)
    if clave == "POST /cafeterias/{cafe}/barra/premio":
        return reservas.entregar_premio(d.get("pase"), cafe, d.get("visita"))
    return reservas.validar_pase(d.get("pase"), cafe)


@ruta
def cafeteria(evento):
    cafe, red = _autorizar(evento)
    clave = evento["routeKey"]
    if clave == "POST /cafeterias/{cafe}/revisiones/{tx}/resolver":
        reservas.resolver_revision(evento["pathParameters"]["tx"], _json(evento).get("nota"), cafe, red)
        return {"ok": True}
    if clave == "POST /cafeterias/{cafe}/reservas/{id}/verificar":
        return reservas.verificar_con_pey(evento["pathParameters"]["id"], cafe)
    fecha = _consulta(evento, "fecha") or datetime.now(config.CDMX).strftime("%Y-%m-%d")
    return reservas.resumen(cafe, fecha, red)
