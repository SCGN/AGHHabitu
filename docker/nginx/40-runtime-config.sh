#!/bin/sh
# Escribe el config.json del cliente al arrancar el contenedor (el mismo build sirve para cualquier entorno).
set -e
: "${API_URL:?Define API_URL (URL pública de la API, p. ej. https://api-habitu.dominio/api/v1)}"
# FAILOVER_APP (opcional): clave de la app en AGHFailover; con ella el cliente envía X-Failover-App y usa Discovery para /auth.
FAILOVER_JSON=""
if [ -n "${FAILOVER_APP:-}" ]; then FAILOVER_JSON=", \"failoverApp\": \"${FAILOVER_APP}\""; fi
cat > /usr/share/nginx/html/config.json <<JSON
{ "apiUrl": "${API_URL%/}", "appKey": "gradualhq-habitu", "hostOrigin": "${HOST_ORIGIN:-}"${FAILOVER_JSON} }
JSON
