# Verificación de independencia — GradualHQ Habitu

Fecha: 2026-11-02 · Modo: revisión con evidencia (grep y lectura). Resultado: **sin acoplamientos directos; no hizo falta corregir código**. Un punto menor (tarea de VS Code) queda anotado.

## Tabla de puntos de acoplamiento

| Punto de acoplamiento | Evidencia | Estado |
|---|---|---|
| Imports fuera del repo (servidor) | Script que resuelve cada import relativo de `server/src` (85 ficheros) y `server/prisma`: 0 resuelven fuera de la raíz del repo. | Independiente |
| Imports fuera del repo (cliente) | Mismo script sobre `client/src` (28 ficheros): 0 imports fuera del repo. | Independiente |
| Código compartido / paquetes locales | `server/package.json` y `client/package.json`: ninguna dependencia `file:`, `link:`, workspace ni `@gradualhq/*`. Los contratos son una copia local en `server/src/platform/contracts` y `client/src/app/core/platform-contracts.ts`, comprobada contra `server/openapi/platform.json` por `contracts.conformance.test.ts`. | Independiente (copia verificada) |
| Base de datos | Un único `DATABASE_URL` (`gradualhq_habitu` / `gradualhq_habitu_env`, ver `.env.example`). `prisma/schema.prisma`: «Ninguna FK sale de esta base»; usuarios (`app_users`) y proyectos (`project_refs`) son proyecciones locales; `CardId`, `ProjectId`, `OrgId` son texto. Ningún cliente `pg`/Prisma apunta a otra base: el único `new Client` (`shared/db-init.ts:40`) se conecta a la base `postgres` del MISMO servidor solo para crear la propia. | Independiente |
| Acceso a ficheros o procesos de otras apps | `grep` de `readFileSync/writeFileSync/child_process` en `server/src`: solo `db-init.ts` ejecuta `prisma migrate deploy` sobre su propio esquema. | Independiente |
| Llamadas al host | `server/src/platform/host-client.ts`: HTTP firmado v2 (`/internal/access/query`, `/internal/projects/*`, `/internal/users/lookup`, `/internal/activities`, `/internal/events/publish`). Tokens verificados con el JWKS del host (`HOST_JWKS_URL`), sin consultar su base. | Solo HTTP |
| Llamadas a Kanban / Document | `shared/services.ts`: `kit.relay('gradualhq-kanban', 'internal/...')` = HTTP vía el relay del host (`/internal/relay/<app>/<ruta>`); Habitu no conoce la URL de Kanban. Document no se invoca. Tolerante a fallo: `kanban-links.ts` degrada a la última cifra conocida. | Solo HTTP (vía host) |
| Llamadas entrantes | `/api/v1/internal/*` solo acepta firma v2 con appId `gradualhq`, versión de clave, nonce persistido y ventana de 5 min (`platform/inbound.ts`). | Solo HTTP firmado |
| Cliente → servidores | `fetch` solo en `core/habitu-api.ts` (API propia, `apiBaseUrl` de la sesión), `core/session.ts` (API del host: login/app-token, solo modo autónomo) y `core/config.service.ts` (`config.json`). URLs en `public/config.json`, no en código. | Solo HTTP |
| Modo embebido | `remote-entry/entry.ts`: `createRoutes(session)` expone `./Routes` por Native Federation y provee `HABITU_SESSION` con la sesión del host; la app nunca recibe el token maestro. | Funciona (`federation.config.mjs`, build en verde) |
| Modo autónomo | `app.routes.ts` + `app.config.ts`: login/registro/recuperación propios que validan contra la API del host (sin usuarios locales) y `StandaloneSession` como `HABITU_SESSION`; mismas `habituRoutes()`. | Funciona (`session.spec.ts`) |
| Datos de otras apps en el arranque | `.env` fuera de control de versiones (`git ls-files` no lo lista); `.env.example` solo con marcadores. | Correcto |
| Tarea de VS Code `host-server: dev` | `.vscode/tasks.json:67` arranca el servidor del host en `../GradualHQ/server`. Es una comodidad de desarrollo (otro proceso), no una dependencia de código ni de ejecución. | Aceptable, sin cambio |

## Pruebas relacionadas
- Server: `platform.conformance.integration.test.ts` (firma v2, token, JWKS, host caído → 503), `habitu.integration.test.ts` y `authorization*.test.ts` con host y Kanban simulados por HTTP y PostgreSQL embebido propio.
- Client: `session.spec.ts` (modo autónomo y apps vecinas), `manifest.spec.ts`; `ng build` genera `remoteEntry` (embebido) y el bundle autónomo.
