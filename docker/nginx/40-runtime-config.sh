#!/bin/sh
# Escribe el config.json del cliente al arrancar el contenedor (el mismo build sirve para cualquier entorno).
set -e
: "${API_URL:?Define API_URL (URL pública de la API, p. ej. https://api-habitu.dominio/api/v1)}"
cat > /usr/share/nginx/html/config.json <<JSON
{ "apiUrl": "${API_URL%/}", "appKey": "gradualhq-habitu", "hostOrigin": "${HOST_ORIGIN:-}" }
JSON
