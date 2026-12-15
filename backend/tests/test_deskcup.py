import base64
import json
import os
import pathlib
import sys
from datetime import datetime, timezone

import boto3
import pytest
from moto import mock_aws
from standardwebhooks.webhooks import Webhook

RAIZ = pathlib.Path(__file__).parents[2]
sys.path[:0] = [str(RAIZ / "backend"), str(RAIZ / "dev")]
os.environ.update(
    AWS_DEFAULT_REGION="us-east-1", AWS_ACCESS_KEY_ID="x", AWS_SECRET_ACCESS_KEY="x",
    TABLA="deskcup", DEMO_CENTAVOS="1",
)

import tabla as tabla_local  # noqa: E402
from deskcup import config, handlers, pey, reservas  # noqa: E402

SECRETO = "whsec_" + base64.b64encode(b"secreto-de-pruebas-0123456789").decode()
CLAVE = "clave-de-pruebas"
CREAR_QR = pey.crear_qr
T0 = 1797012000  # viernes 2026-12-11, 12:00 en CDMX


class Reloj:
    t = T0


@pytest.fixture
def reloj(monkeypatch):
    r = Reloj()
    monkeypatch.setattr(reservas.time, "time", lambda: r.t)
    return r


@pytest.fixture(autouse=True)
def nube(monkeypatch, reloj):
    with mock_aws():
        config._cache.clear()
        reservas._tabla = None
        tabla_local.crear()
        ssm = boto3.client("ssm")
        for n, v in {"pey-api-key": "k", "pey-webhook-secret": SECRETO,
                     "secreto-pases": "s", "clave-operador": CLAVE}.items():
            ssm.put_parameter(Name=f"/deskcup/{n}", Value=v, Type="SecureString")
        contador = iter(range(1000))
        monkeypatch.setattr(pey, "crear_qr", lambda *a: (f"idc{next(contador)}", '{"TYP":20}'))
        yield


def llamar(fn, clave, cuerpo=None, ip="1.1.1.1", headers=None, query=None, **ruta):
    r = fn({"routeKey": clave, "body": json.dumps(cuerpo or {}), "pathParameters": ruta,
            "headers": headers or {}, "queryStringParameters": query,
            "requestContext": {"http": {"sourceIp": ip}}})
    return r["statusCode"], json.loads(r["body"])


def apartar(desde=T0, horas=1, cafe="tres-tazas", mesa="1", nombre="Ana", ip="1.1.1.1", **mas):
    return llamar(handlers.reservar, "POST /reservas",
                  {"cafe": cafe, "mesa": mesa, "desde": desde, "horas": horas, "nombre": nombre, **mas}, ip)


def extender(ident):
    return llamar(handlers.reservar, "POST /reservas/{id}/extender", id=ident)


def ver(ident):
    return llamar(handlers.reservar, "GET /reservas/{id}", id=ident)[1]


def evento_pago(reserva, reloj, tx="TX1", monto=None, qr=None, pagado=None):
    guardada = reservas.obtener(reserva["id"])
    return {
        "type": "codi.qr.payment_received", "transactionId": tx, "apiKeyId": "a",
        "amount": int(guardada["centavos"]) / 100 if monto is None else monto,
        "codiQrId": qr or guardada["codiQrId"], "concept": "c", "numRef": guardada["folio"],
        "datePaid": pagado or reloj.t,
        "metadata": {"clabe": "999999999999999999", "externalMetadata": {"reservaId": reserva["id"]}},
    }


def pagar(reserva, reloj, secreto=SECRETO, **kw):
    cuerpo = json.dumps(evento_pago(reserva, reloj, **kw))
    momento = datetime.fromtimestamp(reloj.t, timezone.utc)
    firma = Webhook(secreto).sign("msg_1", momento, cuerpo)  # firmado con el SDK oficial
    r = handlers.webhook({"routeKey": "POST /webhooks/pey", "body": cuerpo, "headers": {
        "Webhook-Id": "msg_1", "Webhook-Timestamp": str(reloj.t), "Webhook-Signature": firma}})
    return r["statusCode"], json.loads(r["body"])


def barra(accion, pase, cafe="tres-tazas", clave=CLAVE, **mas):
    return llamar(handlers.barra, "POST /cafeterias/{cafe}/barra/" + accion, {"pase": pase, **mas},
                  headers={"x-clave-operador": clave}, cafe=cafe)


def validar(pase, cafe="tres-tazas"):
    return barra("validar", pase, cafe)[1]


def libres(desde=T0, horas=1, cafe="tres-tazas"):
    r = llamar(handlers.consultar, "GET /disponibilidad", query={"desde": str(desde), "horas": str(horas)})
    assert r[0] == 200, r
    return r[1]["cafeterias"][cafe]


def sugerencia(desde=T0, horas=1, alcance="red"):
    codigo, r = llamar(handlers.consultar, "GET /disponibilidad", query={
        "desde": str(desde), "horas": str(horas), "sugerir": alcance})
    assert codigo == 200, r
    return r


def ocupar_bloque(cafe, mesa, desde, vence=0):
    reservas.tabla().put_item(Item={"pk": f"CAFE#{cafe}", "sk": f"H#{desde}#mesa{mesa}",
                                     "venceEn": vence})


def test_sugerencia_respeta_primera_llegada_si_hay_mesa():
    r = sugerencia()
    assert r["desde"] == T0 and r["siguiente"] is None
    assert r["cafeterias"]["tres-tazas"]["mesas"]


def test_sugerencia_red_si_todas_las_mesas_estan_ocupadas():
    for cafe in config.CAFETERIAS.values():
        for mesa in cafe["mesas"]:
            ocupar_bloque(cafe["id"], mesa["id"], T0)
    r = sugerencia(horas=2)
    assert not any(c["mesas"] for c in r["cafeterias"].values())
    assert r["siguiente"] == T0 + config.BLOQUE
    assert libres(r["siguiente"], horas=2)["mesas"]


def test_sugerencia_no_confunde_mesas_distintas_en_bloques_consecutivos():
    cafe = config.CAFETERIAS["tres-tazas"]
    b = config.BLOQUE
    # En cada uno de los tres primeros bloques hay una mesa, pero nunca la misma
    # durante dos bloques consecutivos. La primera estancia de una hora inicia en T0 + 2b.
    for i, libre in enumerate(["1", "2", "1"]):
        for mesa in cafe["mesas"]:
            if mesa["id"] != libre:
                ocupar_bloque(cafe["id"], mesa["id"], T0 + i * b)
    r = sugerencia(alcance=cafe["id"])
    assert not r["cafeterias"][cafe["id"]]["mesas"]
    assert r["siguiente"] == T0 + 2 * b
    assert "1" in libres(r["siguiente"])["mesas"]


def test_sugerencia_cafeteria_cerrada_recomienda_apertura_siguiente():
    desde = T0 + 9 * config.HORA  # 21:00, ya cerró Tres Tazas
    r = sugerencia(desde=desde, horas=2, alcance="tres-tazas")
    assert not r["cafeterias"]["tres-tazas"]["mesas"]
    assert r["siguiente"] == T0 + 19 * config.HORA  # sábado 07:00
    assert libres(r["siguiente"], horas=2)["mesas"]


def test_sugerencia_ignora_apartados_vencidos(reloj):
    for mesa in config.CAFETERIAS["molino-norte"]["mesas"]:
        ocupar_bloque("molino-norte", mesa["id"], T0, vence=reloj.t - 1)
    assert sugerencia(alcance="molino-norte")["siguiente"] is None


def test_sugerencia_fuera_del_horizonte_devuelve_nulo():
    desde = T0 + 13 * reservas.DIA + 9 * config.HORA
    r = sugerencia(desde=desde, alcance="tres-tazas")
    assert r["siguiente"] is None


def resumen(clave=CLAVE, cafe="tres-tazas", fecha="2026-12-11"):
    return llamar(handlers.cafeteria, "GET /cafeterias/{cafe}/resumen",
                  headers={"X-Clave-Operador": clave}, query={"fecha": fecha}, cafe=cafe)


def tarjeta(llave):
    return llamar(handlers.consultar, "GET /socios/{socio}", socio=llave)


def test_flujo_completo(reloj):
    codigo, r = apartar(horas=2)
    assert codigo == 200 and r["estado"] == "apartada" and r["centavos"] == 1 and r["lista"] == 14000
    assert r["qr"] and r["socio"] and "pase" not in r and len(r["concepto"]) <= 40 and r["concepto"].isascii()
    assert "1" not in libres()["mesas"] and "1" not in libres(T0 + 5400)["mesas"] and "1" in libres(T0 + 7200)["mesas"]
    assert pagar(r, reloj) == (200, {"resultado": "activada"})
    v = ver(r["id"])
    assert v["estado"] == "pagada" and v["transaccion"] == "TX1" and "qr" not in v and "socio" not in v
    assert v["pase"]["wifi"]["red"]
    for pase in (v["pase"]["token"], v["pase"]["codigo"], v["pase"]["codigo"].lower()):
        assert validar(pase)["pasa"] is True
    assert validar(v["pase"]["token"], "molino-norte")["resultado"] == "otra_cafeteria"
    reloj.t = T0 + 7200
    assert validar(v["pase"]["token"])["resultado"] == "vencido"
    assert "wifi" not in ver(r["id"])["pase"]


def test_catalogo_no_publica_claves_de_internet():
    c = llamar(handlers.consultar, "GET /cafeterias")[1]
    assert len(c["cafeterias"]) == 5 and all(len(x["mesas"]) >= 3 for x in c["cafeterias"])
    assert "wifi" not in json.dumps(c) and "cuentaPey" not in json.dumps(c)


def test_el_pase_no_sirve_antes_ni_sin_pago(reloj):
    _, r = apartar(desde=T0 + 7200)
    token = f"{r['id']}.{reservas.firma_pase(r['id'])}"
    assert validar(token)["resultado"] == "invalido"
    pagar(r, reloj)
    assert validar(token)["resultado"] == "temprano" and "wifi" not in ver(r["id"])["pase"]
    assert validar(token[:-2] + "xx")["resultado"] == "invalido"
    assert validar("ZZZZZZ")["resultado"] == "invalido"
    reloj.t = T0 + 7200 - config.ANTICIPO_SEG
    assert validar(token)["pasa"] is True


def test_vence_sin_pago_y_se_libera(reloj):
    _, r = apartar(panel=True)
    assert apartar(ip="2.2.2.2")[0] == 409
    assert libres()["paneles"] == 2
    reloj.t += config.APARTADO_SEG + 1
    assert ver(r["id"])["estado"] == "vencida"
    reloj.t += config.GRACIA_SEG
    assert "1" in libres()["mesas"] and libres()["paneles"] == 3
    assert apartar(ip="2.2.2.2")[0] == 200


def test_webhook_repetido_activa_una_vez(reloj):
    _, r = apartar()
    assert pagar(r, reloj)[1]["resultado"] == "activada"
    assert pagar(r, reloj)[1]["resultado"] == "duplicado"
    assert resumen()[1]["cobradoCentavos"] == 1 and resumen()[1]["revisiones"] == []


def test_segundo_pago_del_mismo_qr_va_a_revision(reloj):
    _, r = apartar()
    pagar(r, reloj)
    assert pagar(r, reloj, tx="TX2")[1]["resultado"] == "revision"
    assert ver(r["id"])["estado"] == "pagada"
    assert [x["motivo"] for x in resumen()[1]["revisiones"]] == ["pago_repetido"]
    assert resumen(cafe="molino-norte")[1]["revisiones"] == []


def test_monto_distinto_no_activa(reloj):
    _, r = apartar()
    assert pagar(r, reloj, monto=5)[1]["resultado"] == "revision"
    assert ver(r["id"])["estado"] == "revision" and ver(r["id"])["motivo"] == "monto_distinto"


def test_pago_tardio_a_revision_pero_webhook_lento_si_activa(reloj):
    _, r = apartar()
    pagado = reloj.t + 500
    reloj.t += config.APARTADO_SEG + 300  # pagó a tiempo, el aviso tardó
    assert pagar(r, reloj, pagado=pagado)[1]["resultado"] == "activada"
    _, r2 = apartar(desde=T0 + 7200)
    reloj.t += config.APARTADO_SEG + 300
    assert pagar(r2, reloj, tx="TX2")[1]["resultado"] == "revision"
    assert ver(r2["id"])["motivo"] == "pago_tardio"


def test_aviso_lento_con_mesa_ya_revendida(reloj):
    _, r = apartar()
    pagado = reloj.t + 500
    reloj.t += config.APARTADO_SEG + config.GRACIA_SEG + 1
    _, otra = apartar(ip="2.2.2.2")
    assert pagar(r, reloj, pagado=pagado)[1]["resultado"] == "revision"
    assert ver(r["id"])["motivo"] == "horario_ocupado"
    assert pagar(otra, reloj, tx="TX2")[1]["resultado"] == "activada"


def test_pago_de_qr_desconocido_solo_lo_ve_la_red(reloj):
    assert reservas.registrar_pago("TX9", "otro", 1, reloj.t) == "revision"
    assert resumen()[1]["revisiones"][0]["motivo"] == "sin_reserva"
    assert resumen(reservas.clave_de("tres-tazas"))[1]["revisiones"] == []


def test_firma_invalida_o_vieja(reloj):
    _, r = apartar()
    otro = "whsec_" + base64.b64encode(b"otro-secreto-otro-secreto").decode()
    assert pagar(r, reloj, secreto=otro)[0] == 401
    assert handlers.webhook({"routeKey": "x", "body": "{}", "headers": {}})["statusCode"] == 401
    with pytest.raises(pey.FirmaInvalida):
        pey.verificar_firma("{}", {"webhook-id": "a", "webhook-timestamp": str(T0 - 999),
                                   "webhook-signature": "v1,x"}, SECRETO, T0)
    assert ver(r["id"])["estado"] == "apartada"


def test_extension_alarga_el_mismo_pase(reloj):
    _, r = apartar(panel=True)
    assert extender(r["id"])[0] == 409
    pagar(r, reloj)
    pase = ver(r["id"])["pase"]["token"]
    codigo, ext = extender(r["id"])
    assert codigo == 200 and ext["desde"] == T0 + 3600 and ext["panel"] and ext["lista"] == 7000
    reloj.t = T0 + 500
    assert pagar(ext, reloj, tx="TX2")[1]["resultado"] == "activada"
    reloj.t = T0 + 3700
    assert validar(pase)["pasa"] is True
    # Extender desde la extensión sigue colgando de la reserva original.
    _, ext2 = extender(ext["id"])
    pagar(ext2, reloj, tx="TX3")
    reloj.t = T0 + 3 * 3600 - 1
    assert validar(pase)["pasa"] is True
    reloj.t += 1
    assert validar(pase)["resultado"] == "vencido"
    assert resumen()[1]["horasMesa"] == 3 and resumen()[1]["paneles"] == 1


def test_extension_con_mesa_ocupada_o_al_cierre(reloj):
    _, r = apartar()
    pagar(r, reloj)
    apartar(desde=T0 + 3600, ip="2.2.2.2")
    assert extender(r["id"])[0] == 409
    _, tarde = apartar(desde=T0 + 8 * 3600, ip="3.3.3.3")  # termina a las 21:00, la hora de cierre
    pagar(tarde, reloj, tx="TX2")
    assert "cierra" in extender(tarde["id"])[1]["error"]


def test_extension_sin_paneles_conserva_la_mesa(reloj):
    _, r = apartar(panel=True)
    pagar(r, reloj)
    for m in ("2", "3", "4"):
        assert apartar(desde=T0 + 3600, mesa=m, panel=True, ip=m)[0] == 200
    codigo, ext = extender(r["id"])
    assert codigo == 200 and ext["panel"] is False


def test_paneles_limitados(reloj):
    for m in ("1", "2", "3"):
        assert apartar(mesa=m, panel=True, ip=m)[0] == 200
    codigo, r = apartar(mesa="4", panel=True, ip="4")
    assert codigo == 409 and "panel" in r["error"]
    assert "4" in libres()["mesas"]
    assert apartar(mesa="4", ip="4")[0] == 200


def test_si_pey_falla_no_queda_apartado(reloj, monkeypatch):
    def falla(*a):
        raise pey.ErrorPey("HTTP 503")
    monkeypatch.setattr(pey, "crear_qr", falla)
    assert apartar(horas=2, panel=True)[0] == 502
    assert "1" in libres(horas=2)["mesas"] and libres()["paneles"] == 3


def test_traslape_no_deja_horas_a_medias(reloj):
    apartar(desde=T0 + 3600)
    assert apartar(desde=T0, horas=2, ip="2.2.2.2")[0] == 409
    assert "1" in libres()["mesas"]


def test_cada_cafeteria_cobra_en_su_cuenta(monkeypatch):
    enviado = []
    monkeypatch.setattr(pey, "_pedir", lambda m, r, c: enviado.append(c) or {"id": "q", "qrString": "x"})
    CREAR_QR(100, "c", 600, "1", "r", "CUENTA")
    CREAR_QR(100, "c", 600, "1", "r")
    assert enviado[0]["bankAccountId"] == "CUENTA" and enviado[0]["amount"] == 1
    assert "bankAccountId" not in enviado[1]


@pytest.mark.parametrize("malo", [
    {"desde": T0 - 1800}, {"desde": T0 + 1}, {"desde": "x"}, {"desde": True}, {"horas": 0},
    {"horas": 9}, {"horas": 1.5}, {"nombre": "  "}, {"desde": T0 + 40 * 86400},
    {"desde": T0 + 8 * 3600, "horas": 2},  # cierra a las 21:00
])
def test_entradas_invalidas(malo):
    assert apartar(**malo)[0] == 400


def test_domingo_cerrado_y_veinticuatro_horas():
    domingo = T0 + 2 * 86400
    assert libres(domingo, cafe="cafe-balcon") == {"abierta": False, "mesas": [], "paneles": 0}
    assert apartar(desde=domingo, cafe="cafe-balcon")[0] == 400
    assert apartar(desde=T0 + 11 * 3600, horas=3, cafe="molino-norte")[0] == 200  # cruza la medianoche


def test_cafeteria_mesa_y_fecha_invalidas():
    assert apartar(cafe="no")[0] == 404 and apartar(cafe=["x"])[0] == 404
    assert apartar(mesa="99")[0] == 404 and apartar(mesa=["1"])[0] == 404
    assert llamar(handlers.consultar, "GET /cafeterias/{cafe}/dia", query={"fecha": "x"}, cafe="tres-tazas")[0] == 400
    assert llamar(handlers.consultar, "GET /disponibilidad", query={"desde": "x", "horas": "1"})[0] == 400
    assert ver("nada")["error"] and tarjeta("nada")[0] == 404


def test_dia_muestra_huecos(reloj):
    apartar(horas=1)
    d = llamar(handlers.consultar, "GET /cafeterias/{cafe}/dia", query={"fecha": "2026-12-11"}, cafe="tres-tazas")[1]
    por_hora = {x["desde"]: x["libres"] for x in d["tramos"]}
    assert por_hora[T0] == 5 and por_hora[T0 + 3600] == 6 and max(por_hora) == T0 + 17 * 1800


def test_limite_por_ip():
    codigos = [apartar(desde=T0 + i * 3600)[0] for i in range(config.MAX_APARTADOS_POR_IP + 1)]
    assert codigos[-1] == 429 and set(codigos[:-1]) == {200}


def test_lo_pagado_no_cuenta_para_el_limite(reloj):
    for i in range(config.MAX_APARTADOS_POR_IP + 2):
        codigo, r = apartar(desde=T0 + i * 3600)
        assert codigo == 200
        pagar(r, reloj, tx=f"TX{i}")
        assert ver(r["id"])["estado"] == "pagada"


def test_cafe_ilimitado_para_una_persona(reloj):
    _, r = apartar(horas=3)
    pagar(r, reloj)
    pase = ver(r["id"])["pase"]["codigo"]
    codigo, v = barra("cafe", pase)
    assert codigo == 200 and v["cafes"] == 1 and v["siguienteCafe"] == T0 + 2700
    reloj.t += 60
    codigo, v = barra("cafe", pase)
    assert codigo == 409 and "12:45" in v["error"]
    reloj.t = T0 + 2700
    assert barra("cafe", pase)[1]["cafes"] == 2
    assert barra("cafe", "ZZZZZZ")[0] == 409
    assert resumen()[1]["cafes"] == 2


def visitar(reloj, llave, n, **mas):
    """Reserva, paga y llega a la barra. Cada visita en un día distinto."""
    _, r = apartar(desde=reloj.t, socio=llave, ip=str(n), **mas)
    pagar(r, reloj, tx=f"V{n}")
    assert validar(ver(r["id"])["pase"]["token"])["pasa"]
    return r


def test_visitas_y_premios(reloj):
    r = visitar(reloj, None, 1)
    llave = r["socio"]
    validar(ver(r["id"])["pase"]["token"])  # escanear otra vez no suma visitas
    c = tarjeta(llave)[1]
    assert c["visitas"] == 1 and c["siguiente"]["faltan"] == 2
    assert [p["tipo"] for p in c["premios"]] == ["descuento"]
    reloj.t += 86400
    r = visitar(reloj, llave, 2, premio=1)
    assert r["lista"] == 5600 and r["socio"] == llave  # 20% menos
    assert tarjeta(llave)[1]["premios"] == []
    assert apartar(desde=reloj.t + 7200, socio=llave, premio=1, ip="9")[0] == 409
    reloj.t += 86400
    r = visitar(reloj, llave, 3)
    pase = ver(r["id"])["pase"]["token"]
    assert [p["visita"] for p in validar(pase)["premios"]] == [3]
    assert barra("premio", pase, visita=3)[1]["premios"] == []
    assert barra("premio", pase, visita=3)[0] == 409


def test_la_cuenta_de_premios_vuelve_a_empezar(reloj):
    r = {"socio": visitar(reloj, None, 1)["socio"]}
    for _ in range(9):
        reservas._contar_visita(r)
    c = tarjeta(r["socio"])[1]
    assert c["visitas"] == 10 and c["enVuelta"] == 0 and c["siguiente"]["faltan"] == 1
    assert [p["visita"] for p in c["premios"]] == [1, 3, 6, 10]
    reservas._contar_visita(r)
    assert tarjeta(r["socio"])[1]["premios"][-1]["visita"] == 11


def test_descuento_vuelve_si_no_se_paga(reloj):
    llave = visitar(reloj, None, 1)["socio"]
    reloj.t += 86400
    assert apartar(desde=reloj.t, socio=llave, premio=1)[0] == 200
    assert tarjeta(llave)[1]["premios"] == []
    reloj.t += config.APARTADO_SEG + config.GRACIA_SEG + 1
    assert len(tarjeta(llave)[1]["premios"]) == 1
    assert apartar(desde=reloj.t - reloj.t % 1800 + 1800, socio=llave, premio=1, ip="8")[0] == 200


@pytest.mark.parametrize("premio", [1, 3, "1", True, 99])
def test_descuentos_inventados(premio):
    assert apartar(premio=premio)[0] == 409
    assert apartar(premio=premio, socio="inventada")[0] == 409


def test_cada_cafeteria_con_su_clave(reloj):
    suya = reservas.clave_de("tres-tazas")
    assert resumen("mala")[0] == 401 and resumen("ñ")[0] == 401 and resumen("")[0] == 401
    assert resumen(suya)[0] == 200 and "claveCafeteria" not in resumen(suya)[1]
    assert resumen(suya, "molino-norte")[0] == 401
    assert resumen()[1]["claveCafeteria"] == suya
    assert barra("validar", "ZZZZZZ", "molino-norte", suya)[0] == 401
    _, r = apartar()
    pagar(r, reloj, monto=5)
    ruta = "POST /cafeterias/{cafe}/revisiones/{tx}/resolver"
    def resolver(cafe, clave, nota="devuelto"):
        return llamar(handlers.cafeteria, ruta, {"nota": nota}, headers={"x-clave-operador": clave}, cafe=cafe, tx="TX1")[0]
    assert resolver("molino-norte", CLAVE) == 404
    assert resolver("tres-tazas", suya, "") == 400
    assert resolver("tres-tazas", suya) == 200
    assert resumen()[1]["revisiones"] == []


def test_verificar_con_pey_si_no_llego_el_webhook(reloj, monkeypatch):
    _, r = apartar()
    monkeypatch.setattr(pey, "pagos_de_qr", lambda q: [{"id": "TX1", "amount": 0.01, "datePaid": reloj.t}])
    h = {"x-clave-operador": CLAVE}
    ruta = "POST /cafeterias/{cafe}/reservas/{id}/verificar"
    assert llamar(handlers.cafeteria, ruta, headers=h, id=r["id"], cafe="molino-norte")[0] == 404
    c, v = llamar(handlers.cafeteria, ruta, headers=h, id=r["id"], cafe="tres-tazas")
    assert c == 200 and v["estado"] == "pagada"
    assert pagar(r, reloj)[1]["resultado"] == "duplicado"


def test_nunca_se_guarda_la_clabe(reloj, capsys):
    _, r = apartar()
    pagar(r, reloj)
    assert "999999999999999999" not in str(reservas.tabla().scan()["Items"])
    assert "999999999999999999" not in capsys.readouterr().out


def test_tiempo_continuo_y_reserva_contigua(reloj):
    # A las 12:00 se puede llegar hasta las 18:00, sin invadir la siguiente reserva.
    _, r = apartar(desde=T0 + 6 * config.HORA, mesa="2", panel=True)
    assert pagar(r, reloj)[0] == 200
    assert apartar(desde=T0 + 8 * config.HORA, mesa="2")[0] == 200
    datos = libres(horas=6)
    assert datos["minutosLibres"]["2"] == 360
    assert datos["minutosLibres"]["1"] == 540  # libre hasta el cierre
    assert "2" in datos["mesas"] and datos["paneles"] == 3
    assert "2" not in libres(horas=7)["mesas"]
    assert libres(horas=7)["minutosLibres"]["2"] == 360
    assert libres(T0 + 6 * config.HORA)["minutosLibres"]["2"] == 0
    assert libres(T0 + 7 * config.HORA)["minutosLibres"]["2"] == 60


def test_tiempo_continuo_media_hora_y_apartado_vencido(reloj):
    _, r = apartar(desde=T0 + 5 * config.BLOQUE)
    assert libres()["minutosLibres"]["1"] == 150
    assert "1" in libres(horas=2)["mesas"]
    assert "1" not in libres(horas=3)["mesas"]
    reloj.t = r["venceEn"] + config.GRACIA_SEG + 1
    assert libres()["minutosLibres"]["1"] == 540


def test_tiempo_continuo_cierre_y_medianoche():
    tarde = libres(desde=T0 + 17 * config.BLOQUE)
    assert not tarde["abierta"] and tarde["mesas"] == []
    assert tarde["minutosLibres"]["1"] == 30
    assert apartar(desde=T0 + 14 * config.HORA, cafe="molino-norte")[0] == 200
    noche = libres(desde=T0 + 11 * config.HORA, horas=3, cafe="molino-norte")
    assert noche["minutosLibres"]["1"] == 180
    assert noche["minutosLibres"]["2"] == 1440
    assert "1" in noche["mesas"]
