#!/bin/sh
# Copia la app al plugin y genera wordpress/deskcup-reservas.zip
set -eu
cd "$(dirname "$0")"
rm -rf deskcup-reservas/assets deskcup-reservas.zip
mkdir -p deskcup-reservas/assets/vendor deskcup-reservas/assets/fonts
cp ../web/identidad.css deskcup-reservas/assets/
cp ../web/fonts/HankenGrotesk-*.woff2 ../web/fonts/LICENSE-Hanken-Grotesk.txt deskcup-reservas/assets/fonts/
cp ../web/deskcup-app.js ../web/deskcup-estilo.js ../web/plano.js ../web/qr.js ../web/comun.js deskcup-reservas/assets/
cp -R ../web/fotos deskcup-reservas/assets/
cp ../web/vendor/qrcode.js deskcup-reservas/assets/vendor/
zip -qr deskcup-reservas.zip deskcup-reservas -x '*.DS_Store'
echo "Listo: wordpress/deskcup-reservas.zip"
