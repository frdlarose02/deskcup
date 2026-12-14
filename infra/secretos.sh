#!/bin/sh
# Guarda los secretos de Deskcup en SSM Parameter Store, cifrados.
# Los valores se escriben sin mostrarse y no quedan en el historial ni en el repositorio.
set -eu

guardar() { # nombre; el valor llega por la entrada estándar
  python3 -c 'import json,sys; print(json.dumps({"Name":"/deskcup/"+sys.argv[1],"Value":sys.stdin.read().strip(),"Type":"SecureString","Overwrite":True}))' "$1" \
    | aws ssm put-parameter --cli-input-json file:///dev/stdin >/dev/null
  echo "Guardado: /deskcup/$1"
}
existe() { aws ssm get-parameter --name "/deskcup/$1" >/dev/null 2>&1; }
preguntar() { # nombre, texto
  printf '%s (Enter para dejar el actual): ' "$2"
  stty -echo; read -r valor || true; stty echo; echo
  if [ -n "$valor" ]; then printf '%s' "$valor" | guardar "$1"; fi
  valor=
}

aws sts get-caller-identity >/dev/null
trap 'stty echo' EXIT INT TERM
preguntar pey-api-key 'API key de Pey'
preguntar pey-webhook-secret 'Secreto del webhook de Pey (empieza con whsec_)'
existe secreto-pases || openssl rand -hex 32 | guardar secreto-pases
if ! existe clave-operador; then
  clave=$(openssl rand -hex 6)
  printf '%s' "$clave" | guardar clave-operador
  echo "Clave maestra del personal (guárdala; abre todas las cafeterías y es la que se entrega al jurado): $clave"
fi
