# AGHHabitu

Sección Crecimiento completa: áreas de vida, objetivos con resultados clave, hábitos, diario, logros, acciones semanales, XP y rangos.

Aplicación **independiente** de la plataforma GradualHQ: se ejecuta sola (con su propio inicio de sesión, registro y recuperación de contraseña) o dentro del *body* de GradualHQ sin volver a iniciar sesión. Credenciales validadas contra GradualHQ (`/auth/login`), emitiendo token acotado a esta app (RS256, `aud = gradualhq-habitu`) que el backend verifica mediante clave pública.

| Dominio | Componentes y Tecnologías |
|---|---|
| API | `server/` — Node 22 · Fastify 4 · Prisma · PostgreSQL · Zod · TypeScript — puerto `3003` |
| Cliente | `client/` — Angular 22 (standalone, signals) — puerto `4203` |
| Base de datos | `agh_habitu` (producción) / `agh_habitu_dev` (desarrollo) — exclusiva de esta app (nombres, tablas y campos en snake_case) |
| Integración | Solo HTTP con el host (JWKS, canal firmado propio, bus de eventos y relay hacia Kanban): `server/src/platform/`, contrato fijado en `server/openapi/platform.json` |

## Arquitectura
- **Datos propios**: `areas`, `goals`, `habits`, `journal_entries`, `wins`, `weekly_actions`, `xp_events`… La relación proyecto–área vive aquí (`area_projects`).
- **Con AGHKanban**: el % de un objetivo automático sale de las tarjetas archivadas (`card.progress_changed`); las acciones semanales vinculadas se sincronizan por `card.updated`/`card.deleted` y por el comando firmado `cards/action-sync`; publica `goal.upserted` y `goal.deleted`. Sin Kanban degrada a los últimos valores conocidos.
- **Tareas programadas**: archivado semanal de acciones (domingo 00:00 UTC) y fotos semanales de las áreas (lunes 00:10).

**Cliente**: Áreas, objetivos, semana, hábitos, diario, logros y ranking. Expone `./Routes` (`createRoutes(session)`) para que GradualHQ lo monte, y trae su propio login para el modo autónomo (`config.json` en runtime: `gradualhqApiUrl`, `apiUrl`).

## Puesta en marcha (desarrollo)

> **Recomendado:** usa la puesta en marcha única del host (`../gradualhq/README.md` → `scripts/setup.ps1` y luego `scripts/dev-all.ps1`): compila los contratos, instala las cuatro apps y crea los `server/.env` con la misma clave y el mismo secreto.
>
> La identidad es propia: **no hace falta ningún host** (`http://localhost:4203`, API en `:3003`). Con `HOST_BASE_URL` vacío solo hay identidad propia; si se rellena, además se aceptan los tokens de GradualHQ y se mantienen las llamadas firmadas. Con `SMTP_HOST` vacío los correos solo se registran en consola. Usa siempre `localhost`, no `127.0.0.1` (la cookie de sesión es `SameSite=Strict`).

```bash
# Requisitos: Node 22.22.3+ o 24.15+ y acceso a la base común de desarrollo (ver README del host)

cd server
cp .env.example .env        # rellenar (DATABASE_URL, HOST_BASE_URL, GRADUALHQ_APP_SECRET…)
npm ci
npm run dev                 # crea la base si no existe y aplica las migraciones

cd ../client
npm ci
npm start
```
En desarrollo se usa `agh_habitu_dev` (se crea sola si no existe); en producción, `agh_habitu` debe existir de antemano.

## Pruebas y QA
```bash
# Servidor (integración contra PostgreSQL embebido)
cd server && npm test

# Cliente (Vitest / Angular test runner)
cd client && npm test

# Ejecución de QA canónico (PowerShell)
pwsh -File .\run-qa.ps1 -TargetDir (Get-Item .\client).FullName
pwsh -File .\run-qa.ps1 -TargetDir (Get-Item .\server).FullName
```
`GET /health` responde `{ "app": "AGHHabitu" }` (clave de AGHFailover: `gradualhq-habitu`).

## Alta en GradualHQ
En desarrollo, GradualHQ da de alta esta app en su catálogo al arrancar (idempotente). Para repetirlo a mano o con otras URL, desde `../gradualhq/server`: `npm run seed:catalog`.

## Identidad, cuentas y seguridad
- **Sesión**: token de acceso RS256 de 15 min (solo en memoria del cliente) y refresh opaco rotado en una cookie `HttpOnly; SameSite=Strict; Path=/api/v1/auth` (`aghhabitu_refresh`). Reutilizar un refresh ya rotado revoca toda la familia. Claves públicas en `/.well-known/jwks.json`.
- **Contraseñas**: Argon2id, de 12 a 128 caracteres, fuera de filtraciones conocidas (HIBP con k-anonimato). El login no distingue correo inexistente de contraseña errónea.
- **Cuentas y roles**: cada usuario tiene su cuenta (titular y administrador); roles `admin`, `user` y `viewer`; las invitaciones entran como `viewer`; cambiar roles o expulsar exige la contraseña. La membresía y el estado del usuario se reconsultan en la base de datos en cada petición.
- **Verificación en dos pasos** (TOTP) con 10 códigos de recuperación; **acceso con Google** (código OAuth con ventana emergente, vinculado por `sub`).
- **Privacidad**: actividad propia, exportación en JSON y baja en dos fases (14 días recuperable iniciando sesión).
- **Variables** (`server/.env`, nunca versionado): `HOST_BASE_URL` (vacío = solo identidad propia), `IAM_JWT_PRIVATE_KEY`, `IAM_ISSUER`, `IAM_APP_URL`, `IAM_OWNER_EMAIL`, `IAM_PWNED_CHECK`, `SMTP_*`/`EMAIL_FROM`/`EMAIL_FROM_NAME` (la contraseña SMTP puede venir de Infisical: `INFISICAL_*_GOOGLE` e `INFISICAL_SECRET_SMTP_PASSWORD_GOOGLE`), `GOOGLE_CLIENT_ID` y el secreto en Infisical (`INFISICAL_SECRET_GOOGLE_CLIENT_SECRET`).
- **Bases de datos**: `agh_habitu` (producción) y `agh_habitu_dev` (desarrollo). Usuario de pruebas: `npx tsx src/scripts/dev-user.ts <correo> <fichero>` (solo en bases `*_dev`).
- **F5 en VS Code**: «AGHHabitu: servidores + navegador normal (acceso con Google)» arranca servidor y cliente y abre tu navegador (Google rechaza los lanzados con depurador).
