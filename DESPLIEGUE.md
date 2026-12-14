# Desplegar Deskcup

Orden importante: primero se despliega (así existe la URL del webhook), luego se registra en Pey y al final se guardan los secretos.

## 1. Pey

1. Entra a [portal.pey.mx](https://portal.pey.mx) y crea tu perfil.
2. En **Finance**, crea una cuenta de tipo `codi`.
   - Registrar una cuenta propia tarda **5 días hábiles**. Regístrala de todos modos, pero no la esperes.
   - Para el hackatón registra la cuenta de pruebas que Pey publica en [su guía](https://docs.pey.mx/docs/tutorials/getting-started/create-an-api-key/). Se activa al momento. Lo que se paga ahí no se devuelve, así que cobra $0.01.
3. En **Developer**, crea una API key ligada a esa cuenta. No la pegues en ningún chat ni archivo.

## 2. AWS

1. Crea la cuenta y define un límite o alerta de gasto.
2. Instala [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) e inicia sesión desde la terminal.
3. Usa la región que tenga asignada tu cuenta. En las cuentas nuevas por proyecto es una sola, por ejemplo `us-east-2`.

## 3. Desplegar

Desde la carpeta `infra`, solo la primera vez:

```bash
npm ci
```

```bash
npx cdk bootstrap
```

Y cada vez que haya cambios:

```bash
npm run deploy
```

Al terminar imprime `SitioUrl`, `ApiUrl` y `WebhookUrl`.

## 4. Conectar Pey

1. En **Developer**, abre el engrane de tu API key y registra `WebhookUrl`. Copia el secreto `whsec_…`.
2. Desde `infra`, guarda los secretos. Te los pide uno por uno sin mostrarlos, y al final imprime la clave maestra del personal:

```bash
sh secretos.sh
```

## 5. Probar con un pago real

Reserva una mesa en `SitioUrl`, paga $0.01 desde tu banco y confirma que la pantalla cambie sola. Si no cambia, revisa **Webhook Logs** en el portal de Pey y usa "Verificar con Pey" en **Mi cafetería**. Para pruebas de noche usa Molino Norte, que abre 24 horas.

Con la clave maestra, **Mi cafetería** muestra al final la clave propia de cada cafetería, que es la que se entrega a su personal.

## 6. WordPress

Desde la raíz del proyecto:

```bash
sh wordpress/empaquetar.sh
```

Sube `wordpress/deskcup-reservas.zip` en **Plugins > Añadir nuevo**, actívalo, pega `ApiUrl` en **Deskcup > Ajustes** y elige la cafetería.

## Ajustes

En `infra/cdk.json`:

- `demoCentavos`: centavos que se cobran por reserva en la demo. `0` cobra el precio real.
- `apartadoSeg`: duración del apartado y del QR. El mínimo que acepta Pey es 360.

Para que cada cafetería cobre en su propia cuenta, registra su cuenta en Pey y pon su identificador en `cuentaPey`, dentro de `backend/deskcup/cafeterias.json`.

## Despliegue actual

Publicado el 13 de diciembre de 2026 en `us-east-2`, pila `Deskcup`, sin `cdk bootstrap`.

- Sitio: https://d1docci5jujk9b.cloudfront.net
- API: https://ozpcveon3j.execute-api.us-east-2.amazonaws.com
- Webhook para Pey: https://ozpcveon3j.execute-api.us-east-2.amazonaws.com/webhooks/pey
- Archivos de la pila: cubeta privada `deskcup-archivos-60e1679e`

La región sale de `region` en `infra/cdk.json` y debe coincidir con la de la cuenta: los permisos de la API la llevan escrita. Para actualizar, genera la plantilla con `npx cdk synth -c cubeta=deskcup-archivos-60e1679e`, sube los archivos nuevos a la cubeta y actualiza la pila.
