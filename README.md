# Deskcup

**Cualquier cafetería puede ser tu oficina por unas horas.** Deskcup es una red de cafeterías que separan una zona de trabajo y la ofrecen por hora: mesa con contacto, internet solo para quien reserva y café para una persona. Eliges la más cercana, escoges tu mesa en el plano y la pagas con CoDi. Desde que llega el pago, es tuya en ese horario.

**Demo:** https://d1docci5jujk9b.cloudfront.net

Proyecto para el Hackatón México 2026. Usa el API de Pey para cobrar con CoDi; no es un producto de Pey ni de Banco de México.

## Qué resuelve

- **Quien trabaja fuera de casa** llega a una cafetería en hora pico sin saber si habrá lugar, contacto o buen internet.
- **La cafetería** no cobra el tiempo de mesa: quien se queda tres horas con un café ocupa el lugar sin dejar ingreso.

Cada cafetería entra con un mínimo de tres mesas separadas del resto. El panel acústico se renta por visita. Las visitas suman premios en toda la red. Quien ya está en la cafetería escanea el código de la mesa y la aparta ahí mismo.

## Cómo usa CoDi y el API de Pey

1. La persona elige mesa, horario y si quiere panel. El servidor retiene la mesa y pide el cobro: `POST /codi/qr` con monto exacto, concepto y `expiration`.
2. La expiración del QR **es** el tiempo de apartado. Si vence sin pago, la mesa se libera sola.
3. Al pagar llega el webhook `codi.qr.payment_received`. Se verifica la firma (Standard Webhooks) y, en una sola transacción, se registra el pago y se confirma la mesa.
4. Se emite el pase. La barra lo escanea, sienta a la persona, sirve su café y entrega sus premios.
5. "Quedarme una hora más" es otro cobro CoDi que alarga el mismo pase.

| Situación | Qué hace Deskcup |
| --- | --- |
| El webhook llega repetido | Se aplica una vez, por `transactionId` |
| Pagan dos veces el mismo QR (CoDi lo permite) | La reserva sigue activa y el segundo pago va a revisión |
| Monto distinto o pago tardío | No se activa; va a revisión de la cafetería |
| Pagó a tiempo pero el aviso tardó | Se activa, si nadie más tomó la mesa |
| El webhook nunca llegó | "Verificar con Pey" consulta `GET /transaction/codi/qr/{id}` |
| Pey no responde al crear el cobro | La mesa se suelta y se avisa |

**El dinero no pasa por Deskcup.** Cada cafetería puede tener su propia cuenta (`cuentaPey`, que se envía como `bankAccountId`); si no la tiene, se usa la ligada a la API key. El webhook incluye la CLABE de quien paga: no se guarda ni se registra.

## Privacidad

La ubicación se usa solo en el navegador para ordenar las cafeterías; nunca se envía. No se piden correo ni teléfono: la tarjeta de visitas es una clave guardada en el dispositivo.

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `backend/deskcup` | Lambdas en Python, sin dependencias externas. La red está en `cafeterias.json` |
| `backend/tests` | Pruebas |
| `infra` | AWS CDK: API Gateway, Lambda, DynamoDB, S3 y CloudFront |
| `web` | Reservar, barra y panel de la cafetería |
| `marca` | Logo |
| `wordpress/deskcup-reservas` | Plugin para el sitio de cada cafetería: bloque, shortcode y reservas del día. Componente separable |
| `dev` | Servidor local con AWS y Pey **simulados**. No se despliega |

## Correr en local

```bash
python3 -m venv .venv && .venv/bin/pip install -r dev/requirements.txt
```

```bash
.venv/bin/python dev/servidor.py
```

Abre http://localhost:4180. En http://localhost:4180/banco se simulan los pagos. La clave local del personal es `demo-local`.

Pruebas:

```bash
.venv/bin/python -m pytest -q backend/tests
```

Para desplegar, sigue [DESPLIEGUE.md](DESPLIEGUE.md).

## Alcance de esta versión

- Las cinco cafeterías son **ficticias**; ubicaciones, precios y velocidades son de ejemplo.
- Agregar una cafetería es editar `cafeterias.json` y desplegar. No hay registro en línea todavía.
- El contacto y la velocidad de internet los declara cada cafetería; la app no los mide.
- El premio lo absorbe la cafetería donde se canjea.
- Las devoluciones las hace la cafetería por fuera y quedan anotadas en su panel.
- Si alguien borra los datos de su navegador pierde su tarjeta de visitas.

## Componentes de terceros

| Componente | Licencia | Uso |
| --- | --- | --- |
| QR Code Generator for JavaScript, Kazuhiko Arase | MIT | Dibujar los QR |
| jsQR | Apache 2.0 | Leer pases con la cámara |
| Hanken Grotesk | OFL 1.1 | Interfaz y reservas. Archivos locales en `web/fonts` |
| Instrument Serif Italic | OFL 1.1 | Énfasis en portada. Carga desde jsDelivr con Georgia de respaldo |
| AWS CDK | Apache 2.0 | Despliegue |
| moto, pytest, standardwebhooks | Apache 2.0 y MIT | Solo desarrollo y pruebas |

No hay componentes propios anteriores al hackatón.
