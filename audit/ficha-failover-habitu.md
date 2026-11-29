# Ficha de AGHFailover: AGHHabitu

Rellena esta ficha cuando la app esté desplegada y registrada en AGHFailover; después pega los valores en las variables indicadas (`server/.env.nas`, `server/.env.render` o la pestaña Env de SCGNDeploy / Environment de Render). Mientras `FAILOVER_PROXY_URL` esté vacía, la app funciona sin AGHFailover.

## 1. Datos que se obtienen de AGHFailover

| Dato | Dónde se obtiene | Variable | Estado |
|---|---|---|---|
| Clave de la app (`X-Failover-App`) | Ficha de la app en AGHFailover | `FAILOVER_APP_KEY` | [ ] pendiente (lo asigna AGHFailover al registrar la app) |
| URL del proxy | Manual de AGHFailover | `FAILOVER_PROXY_URL` | `https://aghfailoverbackend-18.scgn.synology.me` |
| Instancias de Discovery (principal + ≥2 fuera del NAS) | Manual de AGHFailover, §4.5 | `FAILOVER_DISCOVERY_URLS` | [ ] pendiente |
| Cluster de base de datos | Cockpit de DB Failover | `FAILOVER_DB_CLUSTER` | [ ] pendiente (crear el cluster) |
| Token de servicio del cluster | Administrador de AGHFailover (`SERVICE_TOKENS`: `consumidor:cluster:token`) | `FAILOVER_SERVICE_TOKEN` (en Infisical, dentro de `SECRETS`) | [ ] pendiente |
| Orígenes web registrados en el proxy (CORS) | Panel de AGHFailover, campo «Orígenes CORS» de la app | — | [ ] pendiente |
| `HealthUrl` de cada servidor de la app | Panel de AGHFailover | usar `/health/ready` | [ ] pendiente |

## 2. Variables de esta instancia

| Variable | Valor | Nota |
|---|---|---|
| `FAILOVER_NODE_NAME` | `NAS` o `Render` | Solo informativa: sale en «Servidores en uso» |
| `COOKIE_SAMESITE` | `none` al activar AGHFailover | La sesión va directa al backend activo; implica Secure y `CORS_ORIGINS` con el origen web |
| `TRUST_PROXY` | saltos reales de proxy (p. ej. `2`) | Por defecto confía en toda la cadena; con un número, `X-Forwarded-For` no se puede falsificar |
| `HOST_BASE_URL` | `https://aghfailoverbackend-18.scgn.synology.me` | API del host a través del proxy (JWKS e `/internal/*`) |
| `HOST_FAILOVER_APP_KEY` | `aghgradualhq` | Clave del host en AGHFailover (cabecera de esas llamadas) |
| `HOST_ORIGIN` | `https://gradualhq-9.scgn.synology.me` (NAS) / `https://gradualhq.onrender.com` (Render) | Origen web del host (traspaso de sesión por postMessage) |
| `FRAME_ANCESTORS` | orígenes web del host | Quién puede mostrar la app en un iframe |
| `CORS_ORIGINS` | origen web de esta app | Debe estar también en «Orígenes CORS» de AGHFailover |

## 3. Secretos (Infisical)

Carpeta `/habitu`, secreto `SECRETS` (JSON). Contenido de partida: `server/.env.infisical.json` (git-ignorado). Variables de arranque de cada nodo: `INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET`, `INFISICAL_PROJECT_ID`, `INFISICAL_ENVIRONMENT=prod`, `INFISICAL_SECRET_PATH=/habitu`. Los dos nodos (NAS y Render) leen el mismo secreto: comparten la base de datos, así que deben compartir las claves.

## 4. Puesta en marcha

1. [ ] Crear la base `agh_habitu` (NAS y Neon) y registrar el cluster con sus réplicas en AGHFailover. Comprobar que **todos** los nodos aceptan las credenciales y que cada servidor de aplicación alcanza el nodo de BD activo (un backend en Render no llega a la base del NAS si su puerto no está abierto).
2. [ ] Desplegar el backend en el NAS (`Dockerfile.backend`) y en Render, con las variables de esta ficha.
3. [ ] En AGHFailover: registrar los dos servidores de la app con `HealthUrl` = `/health/ready` y el origen web en «Orígenes CORS».
4. [ ] Rellenar `FAILOVER_PROXY_URL`, `FAILOVER_APP_KEY`, `FAILOVER_DB_CLUSTER` y `FAILOVER_SERVICE_TOKEN`; poner `COOKIE_SAMESITE=none`; redesplegar.
5. [ ] Comprobar como Owner: Ajustes → «Servidores en uso» muestra el servidor de aplicación y la base de datos activos, y la conexión real de la instancia.
6. [ ] Probar una parada de mantenimiento del servidor primario desde AGHFailover: la app sigue respondiendo y, tras el cambio, hay que iniciar sesión de nuevo (la cookie de refresco es de un solo servidor).
