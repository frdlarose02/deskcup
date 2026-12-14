"""Configuración y secretos. Los secretos viven solo en SSM Parameter Store."""
import json
import os
import pathlib
import time
from datetime import timedelta, timezone

import boto3

# Ciudad de México no tiene horario de verano desde 2022: UTC-6 todo el año.
CDMX = timezone(timedelta(hours=-6))
HORA = 3600
BLOQUE = 1800  # las mesas se apartan en bloques de media hora

# La API de Pey exige 360 s como mínimo cuando el QR lleva expiración.
APARTADO_SEG = max(360, int(os.environ.get("APARTADO_SEG", "600")))
# La mesa se retiene un poco más que el QR, por si el webhook viene en camino.
GRACIA_SEG = 60
# Diferencia tolerada entre nuestro reloj y el vencimiento que registra CoDi.
HOLGURA_SEG = 30
# Un bloque que ya empezó se puede tomar si no han pasado más de estos segundos.
TARDE_SEG = 15 * 60
# Quien llega un poco antes ya puede sentarse.
ANTICIPO_SEG = 10 * 60
MAX_HORAS = 8
MAX_DIAS = 14
MAX_APARTADOS_POR_IP = 6
MIN_MESAS = 3

PEY_URL = os.environ.get("PEY_URL", "https://api.pey.mx")
PREFIJO = os.environ.get("PREFIJO_SECRETOS", "/deskcup")

_catalogo = json.loads((pathlib.Path(__file__).parent / "cafeterias.json").read_text("utf-8"))
CAFETERIAS = {c["id"]: c for c in _catalogo["cafeterias"]}
PANEL_CENTAVOS = _catalogo["panelCentavos"]
CAFE_CADA_SEG = _catalogo["cafeCadaMin"] * 60
PREMIOS = {p["visita"]: p for p in _catalogo["premios"]}
VUELTA = max(PREMIOS)  # al llegar al último premio, la cuenta vuelve a empezar

for _c in CAFETERIAS.values():
    if len(_c["mesas"]) < MIN_MESAS:
        raise ValueError(f"{_c['id']}: se necesitan al menos {MIN_MESAS} mesas para participar")

_cache = {}


def demo_centavos():
    """Centavos que se cobran por reserva en modo demo. 0 cobra el precio real."""
    return int(os.environ.get("DEMO_CENTAVOS", "0"))


def secreto(nombre):
    """Lee un SecureString y lo recuerda 5 minutos, para poder rotarlo sin desplegar."""
    valor, hasta = _cache.get(nombre, (None, 0))
    if time.time() < hasta:
        return valor
    respuesta = boto3.client("ssm").get_parameter(Name=f"{PREFIJO}/{nombre}", WithDecryption=True)
    valor = respuesta["Parameter"]["Value"].strip()
    _cache[nombre] = (valor, time.time() + 300)
    return valor
