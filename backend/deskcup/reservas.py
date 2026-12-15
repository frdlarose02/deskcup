"""Reglas de negocio: apartar una mesa, confirmarla con el pago, extender, servir y premiar.

Una sola tabla de DynamoDB:
  RES#<id>       la reserva (o la extensión de otra, con `raiz`)
  CAFE#<id>      H#<epoch>#<recurso>: quién tiene cada mesa o panel en cada media hora
  SOC#<llave>    SOC la tarjeta de visitas; PRE#<n> cada premio ganado
  QR#<idc>       del QR de CoDi a su reserva
  COD#<codigo>   del código corto del pase a su reserva
  TX#<id>        cada pago recibido, una sola vez
  IP#<hash>      contador para frenar abusos
"""
import base64
import hashlib
import hmac
import os
import secrets
import time
import unicodedata
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal

import boto3
from boto3.dynamodb.conditions import Key
from boto3.dynamodb.types import TypeSerializer
from botocore.exceptions import ClientError

from . import config, pey
from .config import BLOQUE, CDMX, HORA

ALFABETO = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
MESES = "ene feb mar abr may jun jul ago sep oct nov dic".split()
DIA = 86400
_serializar = TypeSerializer().serialize
_tabla = None


class Rechazo(Exception):
    """Petición que no procede, con un mensaje que la persona puede entender."""

    def __init__(self, codigo, mensaje):
        super().__init__(mensaje)
        self.codigo, self.mensaje = codigo, mensaje


def tabla():
    global _tabla
    if _tabla is None:
        _tabla = boto3.resource("dynamodb").Table(os.environ["TABLA"])
    return _tabla


def ahora():
    return int(time.time())


def _leer(pk, sk):
    return tabla().get_item(Key={"pk": pk, "sk": sk}, ConsistentRead=True).get("Item")


def _transaccion(*operaciones):
    """Ejecuta Put/Update todo-o-nada. Devuelve [] o las causas por operación."""
    lista = []
    for tipo, op in operaciones:
        op = dict(op, TableName=tabla().name)
        for campo in ("Item", "Key", "ExpressionAttributeValues"):
            if campo in op:
                op[campo] = {k: _serializar(v) for k, v in op[campo].items()}
        lista.append({tipo: op})
    try:
        boto3.client("dynamodb").transact_write_items(TransactItems=lista)
        return []
    except ClientError as e:
        if e.response["Error"]["Code"] != "TransactionCanceledException":
            raise
        return [c.get("Code", "None") for c in e.response["CancellationReasons"]]


def _fecha(epoch):
    return datetime.fromtimestamp(int(epoch), CDMX)


def _dia(epoch):
    return _fecha(epoch).strftime("%Y-%m-%d")


def _concepto(cafe, mesa, desde, hasta):
    d, h = _fecha(desde), _fecha(hasta)
    texto = f"{cafe['nombre']} mesa {mesa} {d.day} {MESES[d.month - 1]} {d:%H:%M}-{h:%H:%M}"
    ascii_ = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return ascii_[:40]


def _cafeteria(cafe_id):
    cafe = config.CAFETERIAS.get(cafe_id) if isinstance(cafe_id, str) else None
    if not cafe:
        raise Rechazo(404, "Esa cafetería no participa en Deskcup.")
    return cafe


def _tramos(desde, hasta):
    return range(int(desde), int(hasta), BLOQUE)


def _abierta(cafe, epoch):
    d = _fecha(epoch)
    return d.weekday() in cafe["dias"] and cafe["abre"] <= d.hour < cafe["cierra"]


def _tomado(item, t):
    return bool(item) and (item["venceEn"] == 0 or item["venceEn"] >= t)


def _ocupacion(cafe, desde, hasta):
    """Recursos tomados (mesas y paneles) en cada media hora del rango."""
    consulta = {"KeyConditionExpression": Key("pk").eq(f"CAFE#{cafe['id']}")
                & Key("sk").between(f"H#{desde}", f"H#{hasta}"), "ConsistentRead": True}
    t, tomados = ahora(), {}
    while True:
        pagina = tabla().query(**consulta)
        for i in pagina["Items"]:
            if _tomado(i, t):
                _, epoch, recurso = i["sk"].split("#")
                tomados.setdefault(int(epoch), set()).add(recurso)
        if not pagina.get("LastEvaluatedKey"):
            break
        consulta["ExclusiveStartKey"] = pagina["LastEvaluatedKey"]
    return tomados


def _revisar_horario(desde, horas):
    if type(desde) is not int or desde % BLOQUE:
        raise Rechazo(400, "La hora de llegada no es válida.")
    if type(horas) is not int or not 1 <= horas <= config.MAX_HORAS:
        raise Rechazo(400, f"Puedes reservar de 1 a {config.MAX_HORAS} horas.")
    t = ahora()
    if desde + config.TARDE_SEG < t:
        raise Rechazo(400, "Esa hora ya pasó. Elige otra.")
    if desde > t + config.MAX_DIAS * DIA:
        raise Rechazo(400, f"Puedes reservar hasta con {config.MAX_DIAS} días de anticipación.")


# ---------------------------------------------------------------- consulta

def catalogo():
    publico = ("id", "nombre", "colonia", "lat", "lng", "abre", "cierra", "dias", "centavosHora",
               "mbps", "detalle", "plano", "mesas")
    return {
        "demoCentavos": config.demo_centavos(),
        "apartadoSeg": config.APARTADO_SEG,
        "tardeSeg": config.TARDE_SEG,
        "maxHoras": config.MAX_HORAS,
        "maxDias": config.MAX_DIAS,
        "panelCentavos": config.PANEL_CENTAVOS,
        "cafeCadaMin": config.CAFE_CADA_SEG // 60,
        "premios": list(config.PREMIOS.values()),
        "ahora": ahora(),
        "cafeterias": [{k: c[k] for k in publico} for c in config.CAFETERIAS.values()],
    }


def _libres(cafe, desde, hasta):
    """Minutos seguidos desde la llegada, con un horizonte de 24 h para sedes sin cierre."""
    cierre = next((x for x in _tramos(desde, desde + DIA) if not _abierta(cafe, x)), desde + DIA)
    if cierre == desde:
        return {"abierta": False, "mesas": [], "paneles": 0}
    ocupacion = _ocupacion(cafe, desde, cierre - 1)
    minutos = {}
    for mesa in cafe["mesas"]:
        recurso = f"mesa{mesa['id']}"
        fin = next((x for x in _tramos(desde, cierre) if recurso in ocupacion.get(x, ())), cierre)
        minutos[mesa["id"]] = (fin - desde) // 60

    # Un panel reservado más tarde no reduce el inventario del intervalo solicitado.
    tomados = set().union(*(recursos for x, recursos in ocupacion.items() if x < hasta))
    return {
        "abierta": hasta <= cierre,
        "mesas": [ident for ident, n in minutos.items() if n * 60 >= hasta - desde],
        "minutosLibres": minutos,
        "paneles": sum(f"panel{i}" not in tomados for i in range(1, cafe["paneles"] + 1))
        if hasta <= cierre else 0,
    }


def _siguiente_llegada(cafes, desde, horas):
    """Primera llegada posterior con una misma mesa libre durante toda la estancia."""
    medianoche = int(_fecha(ahora()).replace(hour=0, minute=0, second=0, microsecond=0).timestamp())
    limite = medianoche + config.MAX_DIAS * DIA
    duracion = horas * HORA
    inicio = desde + BLOQUE
    while inicio < limite:
        fin = min(inicio + DIA, limite)
        mejor = None
        for cafe in cafes:
            # Una consulta por sede y rango, incluyendo las estancias que cruzan medianoche.
            ocupacion = _ocupacion(cafe, inicio, fin + duracion - 1)
            recursos = {f"mesa{m['id']}" for m in cafe["mesas"]}
            for llegada in _tramos(inicio, mejor if mejor is not None else fin):
                bloques = _tramos(llegada, llegada + duracion)
                if not all(_abierta(cafe, x) for x in bloques):
                    continue
                tomados = set().union(*(ocupacion.get(x, ()) for x in bloques))
                if recursos - tomados:
                    mejor = llegada
                    break
            if mejor == inicio:
                return mejor
        if mejor is not None:
            return mejor
        inicio = fin
    return None


def disponibilidad(desde, horas, sugerir=None):
    """Qué mesas hay en toda la red para un mismo horario."""
    _revisar_horario(desde, horas)
    cafes = config.CAFETERIAS.values()
    red = {c["id"]: _libres(c, desde, desde + horas * HORA) for c in cafes}
    resultado = {"ahora": ahora(), "desde": desde, "horas": horas, "cafeterias": red}
    if sugerir:
        alcance = list(cafes) if sugerir == "red" else [_cafeteria(sugerir)]
        resultado["siguiente"] = None if any(red[c["id"]]["mesas"] for c in alcance) else _siguiente_llegada(alcance, desde, horas)
    return resultado


def dia(cafe_id, fecha):
    """Mesas libres en cada media hora del día, para encontrar un hueco en hora pico."""
    cafe = _cafeteria(cafe_id)
    try:
        inicio = int(datetime.strptime(fecha or "", "%Y-%m-%d").replace(tzinfo=CDMX).timestamp())
    except ValueError:
        raise Rechazo(400, "La fecha no es válida.") from None
    tomados = _ocupacion(cafe, inicio, inicio + DIA - 1)
    t = ahora()
    return {"ahora": t, "fecha": fecha, "mesas": len(cafe["mesas"]), "tramos": [
        {"desde": x, "libres": sum(f"mesa{m['id']}" not in tomados.get(x, ()) for m in cafe["mesas"])}
        for x in _tramos(inicio, inicio + DIA) if _abierta(cafe, x) and x + config.TARDE_SEG >= t]}


# ------------------------------------------------------------------ tarjeta

def _socio(llave):
    return _leer(f"SOC#{llave}", "SOC") if isinstance(llave, str) and llave else None


def _premios(llave):
    """Premios por usar. Uno apartado en un cobro que venció vuelve a estar disponible."""
    t = ahora()
    items = tabla().query(
        KeyConditionExpression=Key("pk").eq(f"SOC#{llave}") & Key("sk").begins_with("PRE#"),
        ConsistentRead=True)["Items"]
    return [
        {"visita": int(i["sk"][4:]), "tipo": i["tipo"], "texto": i["texto"]}
        for i in items
        if i["estado"] == "disponible" or (i["estado"] == "apartado" and i["venceEn"] < t)]


def tarjeta(llave):
    socio = _socio(llave)
    if not socio:
        raise Rechazo(404, "No encontramos tu tarjeta de visitas.")
    visitas = int(socio["visitas"])
    en_vuelta = visitas % config.VUELTA
    meta = min(v for v in config.PREMIOS if v > en_vuelta)
    return {
        "nombre": socio["nombre"], "visitas": visitas, "enVuelta": en_vuelta, "vuelta": config.VUELTA,
        "siguiente": {"faltan": meta - en_vuelta, "texto": config.PREMIOS[meta]["texto"]},
        "premios": sorted(_premios(llave), key=lambda p: p["visita"]),
    }


def _contar_visita(reserva):
    """Una visita por reserva, y solo cuando la barra recibe a la persona."""
    visitas = int(tabla().update_item(
        Key={"pk": f"SOC#{reserva['socio']}", "sk": "SOC"},
        UpdateExpression="ADD visitas :uno",
        ExpressionAttributeValues={":uno": 1}, ReturnValues="UPDATED_NEW")["Attributes"]["visitas"])
    premio = config.PREMIOS.get((visitas - 1) % config.VUELTA + 1)
    if premio:
        tabla().put_item(Item=dict(
            premio, pk=f"SOC#{reserva['socio']}", sk=f"PRE#{visitas:06d}", estado="disponible", venceEn=0))


# ------------------------------------------------------------------ apartar

def _frenar_abuso(ip):
    """Limita los apartados sin pagar de una misma red. Devuelve el contador usado."""
    if not ip:
        return None
    # Se guarda un HMAC truncado, nunca la IP.
    huella = hmac.new(config.secreto("secreto-pases").encode(), ip.encode(), hashlib.sha256)
    contador = {"pk": f"IP#{huella.hexdigest()[:24]}", "sk": f"BLOQUE#{ahora() // 600}"}
    item = tabla().update_item(
        Key=contador,
        UpdateExpression="ADD cuenta :uno SET borrarEn = :b",
        ExpressionAttributeValues={":uno": 1, ":b": ahora() + HORA},
        ReturnValues="UPDATED_NEW",
    )["Attributes"]
    if item["cuenta"] > config.MAX_APARTADOS_POR_IP:
        raise Rechazo(429, "Hiciste varios apartados seguidos. Espera unos minutos e intenta de nuevo.")
    return contador


def _perdonar(contador):
    """Quien paga no cuenta para el límite: varias personas pueden compartir la misma red."""
    try:
        tabla().update_item(
            Key=contador, UpdateExpression="ADD cuenta :menos",
            ConditionExpression="attribute_exists(pk)", ExpressionAttributeValues={":menos": -1})
    except ClientError as e:
        print(f"no se descontó el apartado pagado detalle={e.response['Error']['Code']}")


def apartar(cafe_id, mesa, desde, horas, nombre, panel=False, llave=None, premio=None, ip=None):
    """Retiene la mesa y crea su cobro. Devuelve la reserva y la llave de la tarjeta."""
    cafe = _cafeteria(cafe_id)
    if mesa not in [m["id"] for m in cafe["mesas"]]:
        raise Rechazo(404, "Esa mesa no existe.")
    nombre = " ".join(str(nombre or "").split())[:40]
    if not nombre:
        raise Rechazo(400, "Escribe tu nombre para el pase.")
    _revisar_horario(desde, horas)
    if not all(_abierta(cafe, x) for x in _tramos(desde, desde + horas * HORA)):
        raise Rechazo(400, f"{cafe['nombre']} no abre en todo ese horario.")
    freno = _frenar_abuso(ip)

    descuento = 0
    if premio is not None:
        ganado = _leer(f"SOC#{llave}", f"PRE#{premio:06d}") if type(premio) is int and _socio(llave) else None
        if not ganado or ganado["tipo"] != "descuento":
            raise Rechazo(409, "Ese descuento ya no está disponible.")
        descuento = int(ganado["porcentaje"])
    if not _socio(llave):
        llave = secrets.token_urlsafe(16)
        tabla().put_item(Item={"pk": f"SOC#{llave}", "sk": "SOC", "nombre": nombre, "visitas": 0, "creadoEn": ahora()})

    lista = cafe["centavosHora"] * horas + (config.PANEL_CENTAVOS if panel is True else 0)
    lista -= lista * descuento // 100
    return _crear(cafe, mesa, desde, horas, nombre, llave, panel is True, lista, freno, premio=premio)


def extender(reserva_id, ip=None):
    """Una hora más en la misma mesa y con el mismo pase: es un cobro nuevo."""
    reserva = obtener(reserva_id)
    raiz = obtener(reserva["raiz"]) if reserva.get("raiz") else reserva
    if raiz["estado"] != "pagada":
        raise Rechazo(409, "Solo se puede extender una reserva pagada.")
    desde = int(raiz["accesoHasta"])
    if desde <= ahora():
        raise Rechazo(409, "Tu tiempo ya terminó. Haz una reserva nueva.")
    cafe = _cafeteria(raiz["cafe"])
    if not all(_abierta(cafe, x) for x in _tramos(desde, desde + HORA)):
        raise Rechazo(409, f"{cafe['nombre']} cierra antes de que termine esa hora.")
    freno = _frenar_abuso(ip)
    # El panel ya se pagó: se conserva si queda alguno libre en la hora extra.
    panel = raiz["panel"] and _libres(cafe, desde, desde + HORA)["paneles"] > 0
    return _crear(cafe, raiz["mesa"], desde, 1, raiz["nombre"], raiz["socio"], panel, cafe["centavosHora"], freno, raiz["id"])


def _tomar(cafe, recurso, reserva, t):
    """Operaciones que retienen una mesa o un panel en cada media hora."""
    return [("Put", {
        "Item": {
            "pk": f"CAFE#{cafe['id']}", "sk": f"H#{x}#{recurso}", "reservaId": reserva["id"],
            "venceEn": reserva["venceEn"] + config.GRACIA_SEG, "borrarEn": reserva["hasta"] + DIA,
        },
        "ConditionExpression": "attribute_not_exists(pk) OR (venceEn > :cero AND venceEn < :t)",
        "ExpressionAttributeValues": {":cero": 0, ":t": t},
    }) for x in _tramos(reserva["desde"], reserva["hasta"])]


def _crear(cafe, mesa, desde, horas, nombre, llave, panel, lista, freno, raiz=None, premio=None):
    t = ahora()
    vence = t + config.APARTADO_SEG
    hasta = desde + horas * HORA
    reserva = {
        "pk": None, "sk": "RES",
        "id": secrets.token_urlsafe(16),
        "folio": f"{secrets.randbelow(9_000_000) + 1_000_000}",
        "codigo": "".join(secrets.choice(ALFABETO) for _ in range(6)),
        "cafe": cafe["id"], "mesa": mesa, "nombre": nombre, "socio": llave, "panel": bool(panel),
        "desde": desde, "hasta": hasta, "accesoHasta": hasta,
        "lista": lista, "centavos": config.demo_centavos() or lista,
        "concepto": _concepto(cafe, mesa, desde, hasta),
        "estado": "creando", "creadaEn": t, "venceEn": vence, "cafes": 0,
        "gsi1pk": f"DIA#{cafe['id']}#{_dia(desde)}", "gsi1sk": f"{desde}#{t}",
    }
    reserva["pk"] = f"RES#{reserva['id']}"
    if freno:
        reserva["freno"] = freno
    if raiz:
        reserva["raiz"] = raiz
    if premio is not None:
        reserva["premio"] = premio

    for _ in range(cafe["paneles"] + 1):
        recursos = [f"mesa{mesa}"]
        if panel:
            tomados = set().union(*_ocupacion(cafe, desde, hasta - 1).values())
            libre = next((f"panel{i}" for i in range(1, cafe["paneles"] + 1) if f"panel{i}" not in tomados), None)
            if not libre:
                raise Rechazo(409, "Ya no quedan paneles en ese horario. Puedes reservar la mesa sin panel.")
            recursos.append(libre)
        reserva["recursos"] = recursos
        operaciones = [("Put", {"Item": reserva})]
        for recurso in recursos:
            operaciones += _tomar(cafe, recurso, reserva, t)
        if premio is not None:
            operaciones.append(("Update", {
                "Key": {"pk": f"SOC#{llave}", "sk": f"PRE#{premio:06d}"},
                "UpdateExpression": "SET estado = :a, reservaId = :id, venceEn = :v",
                "ConditionExpression": "estado = :d OR (estado = :a AND venceEn < :t)",
                "ExpressionAttributeValues": {
                    ":a": "apartado", ":d": "disponible", ":id": reserva["id"],
                    ":v": vence + config.GRACIA_SEG, ":t": t},
            }))
        causas = _transaccion(*operaciones)
        if not causas:
            break
        bloques = len(_tramos(desde, hasta))
        if any(c != "None" for c in causas[1:1 + bloques]):
            raise Rechazo(409, "Alguien acaba de apartar esa mesa. Elige otra.")
        if premio is not None and causas[-1] != "None":
            raise Rechazo(409, "Ese descuento ya no está disponible.")
        # Solo chocó el panel: se intenta con otro.
    else:
        raise Rechazo(409, "Ya no quedan paneles en ese horario. Puedes reservar la mesa sin panel.")

    try:
        qr_id, qr_texto = pey.crear_qr(
            reserva["centavos"], reserva["concepto"], config.APARTADO_SEG,
            reserva["folio"], reserva["id"], cafe["cuentaPey"],
        )
        causas = _transaccion(
            ("Update", {
                "Key": {"pk": reserva["pk"], "sk": "RES"},
                "UpdateExpression": "SET estado = :e, codiQrId = :q, qrTexto = :x",
                "ExpressionAttributeValues": {":e": "apartada", ":q": qr_id, ":x": qr_texto},
            }),
            ("Put", {"Item": {"pk": f"QR#{qr_id}", "sk": "QR", "reservaId": reserva["id"]}}),
            ("Put", {
                "Item": {"pk": f"COD#{reserva['codigo']}", "sk": "COD",
                         "reservaId": raiz or reserva["id"], "borrarEn": hasta + 30 * DIA},
                "ConditionExpression": "attribute_not_exists(pk)",
            }),
        )
        if causas:
            raise pey.ErrorPey("no se pudo guardar el QR")
    except pey.ErrorPey as e:
        print(f"error al crear el cobro reserva={reserva['folio']} detalle={e}")
        _soltar(reserva)
        raise Rechazo(502, "No pudimos generar el cobro con CoDi. Tu mesa no quedó apartada; intenta de nuevo.") from None
    return obtener(reserva["id"])


def _si_es_suyo(accion, **peticion):
    """Aplica el cambio solo si el recurso sigue siendo de esa reserva."""
    try:
        accion(ConditionExpression="reservaId = :id", **peticion)
    except ClientError as e:
        if e.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise


def _soltar(reserva):
    for recurso in reserva["recursos"]:
        for x in _tramos(reserva["desde"], reserva["hasta"]):
            _si_es_suyo(tabla().delete_item, Key={"pk": f"CAFE#{reserva['cafe']}", "sk": f"H#{x}#{recurso}"},
                        ExpressionAttributeValues={":id": reserva["id"]})
    if reserva.get("premio") is not None:
        _si_es_suyo(tabla().update_item, Key={"pk": f"SOC#{reserva['socio']}", "sk": f"PRE#{int(reserva['premio']):06d}"},
                    UpdateExpression="SET estado = :d", ExpressionAttributeValues={":id": reserva["id"], ":d": "disponible"})
    tabla().update_item(
        Key={"pk": reserva["pk"], "sk": "RES"},
        UpdateExpression="SET estado = :f",
        ExpressionAttributeValues={":f": "fallida"},
    )


# -------------------------------------------------------------------- pagar

def a_centavos(monto):
    return int((Decimal(str(monto)) * 100).to_integral_value(ROUND_HALF_UP))


def registrar_pago(tx_id, qr_id, centavos, pagado_en, reserva_id=None):
    """Aplica un pago exactamente una vez. Devuelve qué pasó con él.

    Lo llaman el webhook y la verificación manual de la cafetería; ambas usan el mismo
    identificador de transacción, así que no importa cuál llegue primero.
    """
    for _ in range(4):
        vinculo = _leer(f"QR#{qr_id}", "QR")
        ident = vinculo["reservaId"] if vinculo else reserva_id
        reserva = _leer(f"RES#{ident}", "RES") if ident else None
        tx = {
            "pk": f"TX#{tx_id}", "sk": "TX", "txId": tx_id, "codiQrId": qr_id,
            "centavos": centavos, "pagadoEn": pagado_en, "recibidoEn": ahora(),
        }
        if reserva:
            tx.update(reservaId=reserva["id"], folio=reserva["folio"],
                      cafe=reserva["cafe"], esperado=reserva["centavos"])

        if not reserva:
            return _a_revision(tx, None, "sin_reserva")
        if reserva["estado"] == "pagada":
            return _a_revision(tx, None, "pago_repetido")
        if centavos != reserva["centavos"]:
            return _a_revision(tx, reserva, "monto_distinto")
        if pagado_en > reserva["venceEn"] + config.HOLGURA_SEG:
            return _a_revision(tx, reserva, "pago_tardio")

        causas = _activar(tx, reserva)
        if not causas:
            if reserva.get("freno"):
                _perdonar(reserva["freno"])
            return "activada"
        if causas[0] == "ConditionalCheckFailed":
            return "duplicado"
        if "TransactionConflict" in causas or causas[1] == "ConditionalCheckFailed":
            time.sleep(0.1)  # otro proceso tocó la reserva: se vuelve a leer
            continue
        return _a_revision(tx, reserva, "horario_ocupado")
    raise RuntimeError("no se pudo aplicar el pago; Pey puede reintentarlo")


def _activar(tx, reserva):
    suya = {"ConditionExpression": "reservaId = :id"}
    operaciones = [
        ("Put", {"Item": tx, "ConditionExpression": "attribute_not_exists(pk)"}),
        ("Update", {
            "Key": {"pk": reserva["pk"], "sk": "RES"},
            "UpdateExpression": "SET estado = :p, pagadaEn = :en, txId = :tx REMOVE qrTexto",
            "ConditionExpression": "estado = :a",
            "ExpressionAttributeValues": {
                ":p": "pagada", ":a": "apartada", ":en": tx["pagadoEn"], ":tx": tx["txId"],
            },
        }),
    ]
    for recurso in reserva["recursos"]:
        for x in _tramos(reserva["desde"], reserva["hasta"]):
            operaciones.append(("Update", {
                "Key": {"pk": f"CAFE#{reserva['cafe']}", "sk": f"H#{x}#{recurso}"},
                "UpdateExpression": "SET venceEn = :cero", **suya,
                "ExpressionAttributeValues": {":cero": 0, ":id": reserva["id"]},
            }))
    if reserva.get("premio") is not None:
        operaciones.append(("Update", {
            "Key": {"pk": f"SOC#{reserva['socio']}", "sk": f"PRE#{int(reserva['premio']):06d}"},
            "UpdateExpression": "SET estado = :u", **suya,
            "ExpressionAttributeValues": {":u": "usado", ":id": reserva["id"]},
        }))
    if reserva.get("raiz"):
        operaciones.append(("Update", {
            "Key": {"pk": f"RES#{reserva['raiz']}", "sk": "RES"},
            "UpdateExpression": "SET accesoHasta = :h",
            "ConditionExpression": "accesoHasta = :d",
            "ExpressionAttributeValues": {":h": reserva["hasta"], ":d": reserva["desde"]},
        }))
    return _transaccion(*operaciones)


def _a_revision(tx, reserva, motivo):
    """El dinero llegó pero no se puede activar solo: lo decide una persona."""
    tx = dict(tx, motivo=motivo, gsi1pk=f"REV#abierta#{tx.get('cafe', 'red')}", gsi1sk=str(tx["recibidoEn"]))
    try:
        tabla().put_item(Item=tx, ConditionExpression="attribute_not_exists(pk)")
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return "duplicado"
        raise
    if reserva:
        tabla().update_item(
            Key={"pk": reserva["pk"], "sk": "RES"},
            UpdateExpression="SET enRevision = :m",
            ExpressionAttributeValues={":m": motivo},
        )
    return "revision"


# ---------------------------------------------------------------- consultar

def obtener(reserva_id):
    reserva = _leer(f"RES#{reserva_id}", "RES") if isinstance(reserva_id, str) else None
    if not reserva:
        raise Rechazo(404, "No encontramos esa reserva.")
    return reserva


def estado_visible(reserva):
    if reserva["estado"] in ("pagada", "fallida", "creando"):
        return reserva["estado"]
    if reserva.get("enRevision"):
        return "revision"
    return "vencida" if reserva["venceEn"] < ahora() else "apartada"


def firma_pase(reserva_id):
    clave = config.secreto("secreto-pases").encode()
    firma = hmac.new(clave, f"pase:{reserva_id}".encode(), hashlib.sha256).digest()[:16]
    return base64.urlsafe_b64encode(firma).decode().rstrip("=")


def vista(reserva):
    """Lo que puede ver quien reservó."""
    estado = estado_visible(reserva)
    cafe = config.CAFETERIAS[reserva["cafe"]]
    t = ahora()
    v = {
        "id": reserva["id"], "folio": reserva["folio"], "estado": estado,
        "cafe": cafe["id"], "cafeNombre": cafe["nombre"], "colonia": cafe["colonia"],
        "mesa": reserva["mesa"], "panel": reserva["panel"],
        "nombre": reserva["nombre"], "desde": reserva["desde"], "hasta": reserva["hasta"],
        "lista": reserva["lista"], "centavos": reserva["centavos"], "concepto": reserva["concepto"],
        "venceEn": reserva["venceEn"], "ahora": t, "esExtension": bool(reserva.get("raiz")),
    }
    if estado == "apartada":
        v["qr"] = reserva["qrTexto"]
    if estado == "vencida":
        v["confirmando"] = t <= reserva["venceEn"] + config.GRACIA_SEG
    if estado == "revision":
        v["motivo"] = reserva["enRevision"]
    if estado == "pagada":
        raiz = obtener(reserva["raiz"]) if reserva.get("raiz") else reserva
        v["pase"] = {
            "reserva": raiz["id"], "token": f"{raiz['id']}.{firma_pase(raiz['id'])}",
            "codigo": raiz["codigo"], "desde": raiz["desde"], "hasta": raiz["accesoHasta"],
            "llegada": raiz.get("primeraEntrada"), "panel": raiz["panel"], **_cafes(raiz),
        }
        if raiz["desde"] - config.ANTICIPO_SEG <= t < raiz["accesoHasta"]:
            v["pase"]["wifi"] = cafe["wifi"]
        v["transaccion"] = reserva["txId"]
        v["pagadaEn"] = reserva["pagadaEn"]
    return v


# -------------------------------------------------------------------- barra

def _cafes(reserva):
    ultimo = reserva.get("ultimoCafe")
    return {"cafes": reserva["cafes"], "siguienteCafe": ultimo + config.CAFE_CADA_SEG if ultimo else None}


def _buscar_pase(texto):
    texto = str(texto or "").strip()
    corto = texto.replace("-", "").replace(" ", "").upper()
    reserva = None
    if "." in texto:
        ident, _, firma = texto.rpartition(".")
        if hmac.compare_digest(firma.encode(), firma_pase(ident).encode()):
            reserva = _leer(f"RES#{ident}", "RES")
    elif len(corto) == 6:
        vinculo = _leer(f"COD#{corto}", "COD")
        reserva = _leer(f"RES#{vinculo['reservaId']}", "RES") if vinculo else None
    return reserva if reserva and reserva["estado"] == "pagada" else None


def validar_pase(texto, cafe_id):
    """Decide si la persona puede sentarse. El tiempo se revisa aquí, no en el pase."""
    cafe = _cafeteria(cafe_id)
    reserva = _buscar_pase(texto)
    if not reserva:
        return {"resultado": "invalido", "pasa": False}
    t = ahora()
    r = {"cafeteria": config.CAFETERIAS[reserva["cafe"]]["nombre"], "nombre": reserva["nombre"],
         "desde": reserva["desde"], "hasta": reserva["accesoHasta"], "ahora": t, "pasa": False}
    if reserva["cafe"] != cafe["id"]:
        return dict(r, resultado="otra_cafeteria")
    if t < reserva["desde"] - config.ANTICIPO_SEG:
        return dict(r, resultado="temprano")
    if t >= reserva["accesoHasta"]:
        return dict(r, resultado="vencido")
    try:
        tabla().update_item(
            Key={"pk": reserva["pk"], "sk": "RES"},
            UpdateExpression="SET primeraEntrada = :t",
            ConditionExpression="attribute_not_exists(primeraEntrada)",
            ExpressionAttributeValues={":t": t},
        )
        _contar_visita(reserva)
    except ClientError as e:
        if e.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
    return dict(
        r, resultado="valido", pasa=True, mesa=reserva["mesa"], panel=reserva["panel"],
        visitas=_socio(reserva["socio"])["visitas"],
        premios=[p for p in _premios(reserva["socio"]) if p["tipo"] == "barra"], **_cafes(reserva))


def _pase_vigente(texto, cafe_id):
    if not validar_pase(texto, cafe_id)["pasa"]:
        raise Rechazo(409, "Este pase no está vigente en esta cafetería.")
    return _buscar_pase(texto)


def servir_cafe(texto, cafe_id):
    """Café ilimitado para una persona: uno cada cierto tiempo, contra su pase."""
    reserva, t = _pase_vigente(texto, cafe_id), ahora()
    try:
        tabla().update_item(
            Key={"pk": reserva["pk"], "sk": "RES"},
            UpdateExpression="SET ultimoCafe = :t ADD cafes :uno",
            ConditionExpression="attribute_not_exists(ultimoCafe) OR ultimoCafe <= :limite",
            ExpressionAttributeValues={":t": t, ":uno": 1, ":limite": t - config.CAFE_CADA_SEG},
        )
    except ClientError as e:
        if e.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        hora = _fecha(_buscar_pase(texto)["ultimoCafe"] + config.CAFE_CADA_SEG)
        raise Rechazo(409, f"Su siguiente café es a las {hora:%H:%M}.") from None
    return validar_pase(texto, cafe_id)


def entregar_premio(texto, cafe_id, visita):
    reserva = _pase_vigente(texto, cafe_id)
    if type(visita) is not int:
        raise Rechazo(400, "Falta indicar el premio.")
    try:
        tabla().update_item(
            Key={"pk": f"SOC#{reserva['socio']}", "sk": f"PRE#{visita:06d}"},
            UpdateExpression="SET estado = :u, entregadoEn = :t, entregadoPor = :c",
            ConditionExpression="estado = :d AND tipo = :b",
            ExpressionAttributeValues={
                ":u": "usado", ":d": "disponible", ":b": "barra", ":t": ahora(), ":c": cafe_id},
        )
    except ClientError as e:
        if e.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        raise Rechazo(409, "Ese premio ya se entregó.") from None
    return validar_pase(texto, cafe_id)


# --------------------------------------------------------------- cafetería

def clave_de(cafe_id):
    """Clave del personal de una cafetería: no abre las demás."""
    maestra = config.secreto("clave-operador").encode()
    return hmac.new(maestra, f"cafeteria:{cafe_id}".encode(), hashlib.sha256).hexdigest()[:12]


def autorizar(cafe_id, recibida):
    """Devuelve True si entró quien administra toda la red."""
    _cafeteria(cafe_id)
    red = hmac.compare_digest(recibida.encode(), config.secreto("clave-operador").encode())
    if not red and not hmac.compare_digest(recibida.encode(), clave_de(cafe_id).encode()):
        raise Rechazo(401, "La clave no es correcta para esta cafetería.")
    return red


def _consultar_indice(pk):
    items, extra = [], {}
    while True:
        r = tabla().query(IndexName="gsi1", KeyConditionExpression=Key("gsi1pk").eq(pk), **extra)
        items += r["Items"]
        if "LastEvaluatedKey" not in r:
            return items
        extra = {"ExclusiveStartKey": r["LastEvaluatedKey"]}


def resumen(cafe_id, fecha, red=False):
    cafe = _cafeteria(cafe_id)
    try:
        inicio = int(datetime.strptime(fecha, "%Y-%m-%d").replace(tzinfo=CDMX).timestamp())
    except ValueError:
        raise Rechazo(400, "La fecha no es válida.") from None
    filas, ocupadas = [], {}
    for r in _consultar_indice(f"DIA#{cafe_id}#{fecha}"):
        estado = estado_visible(r)
        if estado in ("fallida", "creando"):
            continue
        filas.append({
            "id": r["id"], "folio": r["folio"], "estado": estado, "nombre": r["nombre"],
            "mesa": r["mesa"], "panel": r["panel"], "desde": r["desde"], "hasta": r["hasta"],
            "centavos": r["centavos"], "lista": r["lista"], "transaccion": r.get("txId"),
            "pagadaEn": r.get("pagadaEn"), "llegada": r.get("primeraEntrada"), "cafes": r["cafes"],
            "esExtension": bool(r.get("raiz")),
        })
        if estado == "pagada":
            for x in _tramos(r["desde"], r["hasta"]):
                ocupadas[x] = ocupadas.get(x, 0) + 1
    pagadas = [f for f in filas if f["estado"] == "pagada"]
    abiertos = [x for x in _tramos(inicio, inicio + DIA) if _abierta(cafe, x)]
    revisiones = _consultar_indice(f"REV#abierta#{cafe_id}") + (_consultar_indice("REV#abierta#red") if red else [])
    campos = ("txId", "folio", "centavos", "esperado", "pagadoEn", "motivo")
    salida = {
        "cafeteria": cafe["nombre"], "fecha": fecha, "ahora": ahora(), "mesas": len(cafe["mesas"]), "reservas": filas,
        "cobradoCentavos": sum(f["centavos"] for f in pagadas),
        "listaCentavos": sum(f["lista"] for f in pagadas),
        "horasMesa": sum(f["hasta"] - f["desde"] for f in pagadas) // HORA,
        "horasDisponibles": len(abiertos) * len(cafe["mesas"]) // 2,
        "paneles": sum(f["panel"] and not f["esExtension"] for f in pagadas),
        "cafes": sum(f["cafes"] for f in pagadas),
        "ocupacion": [{"desde": x, "mesas": ocupadas.get(x, 0)} for x in abiertos],
        "revisiones": [{c: i.get(c) for c in campos} for i in revisiones],
    }
    if red:
        salida["claveCafeteria"] = clave_de(cafe_id)
    return salida


def resolver_revision(tx_id, nota, cafe_id, red=False):
    nota = " ".join(str(nota or "").split())[:200]
    if not nota:
        raise Rechazo(400, "Escribe qué hiciste con este pago, por ejemplo: devuelto por transferencia.")
    try:
        tabla().update_item(
            Key={"pk": f"TX#{tx_id}", "sk": "TX"},
            UpdateExpression="SET gsi1pk = :r, nota = :n, resueltaEn = :t",
            ConditionExpression="gsi1pk = :a OR gsi1pk = :b",
            ExpressionAttributeValues={
                ":r": f"REV#resuelta#{cafe_id}", ":a": f"REV#abierta#{cafe_id}",
                ":b": "REV#abierta#red" if red else f"REV#abierta#{cafe_id}", ":n": nota, ":t": ahora()},
        )
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise Rechazo(404, "Esa revisión ya no está abierta.") from None
        raise


def verificar_con_pey(reserva_id, cafe_id):
    """Respaldo si el webhook no llegó: se pregunta a Pey, nunca a una captura."""
    reserva = obtener(reserva_id)
    if reserva["cafe"] != cafe_id:
        raise Rechazo(404, "No encontramos esa reserva.")
    if not reserva.get("codiQrId"):
        raise Rechazo(409, "Esta reserva no tiene un cobro.")
    try:
        pagos = pey.pagos_de_qr(reserva["codiQrId"])
    except pey.ErrorPey as e:
        print(f"error al consultar a Pey folio={reserva['folio']} detalle={e}")
        raise Rechazo(502, "Pey no respondió. Intenta de nuevo en un momento.") from None
    for p in pagos:
        registrar_pago(p["id"], reserva["codiQrId"], a_centavos(p["amount"]), int(p["datePaid"]))
    return {"pagos": len(pagos), "estado": estado_visible(obtener(reserva_id))}
