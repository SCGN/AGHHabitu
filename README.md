# GradualHQ Habitu

Sección Crecimiento completa: áreas de vida, objetivos con resultados clave, hábitos, diario, logros, acciones semanales, XP y rangos.

Aplicación **independiente** de la plataforma GradualHQ: se ejecuta sola (con su propio inicio de sesión, registro y recuperación de contraseña) o dentro del *body* de GradualHQ sin volver a iniciar sesión. Credenciales validadas contra GradualHQ (`/auth/login`), emitiendo token acotado a esta app (RS256, `aud = gradualhq-habitu`) que el backend verifica mediante clave pública.

| Dominio | Componentes y Tecnologías |
|---|---|
| API | `server/` — Node 22 · Fastify 4 · Prisma · PostgreSQL · Zod · TypeScript — puerto `3003` |
| Cliente | `client/` — Angular 22 (standalone, signals) · Native Federation — puerto `4203` |
| Base de datos | `gradualhq_habitu` (producción) / `gradualhq_habitu_env` (desarrollo) — exclusiva de esta app (nombres, tablas y campos en snake_case) |
| Contratos | `@gradualhq/contracts` (repositorio `gradualhq-contracts`) |

## Arquitectura
- **Datos propios**: `areas`, `goals`, `habits`, `journal_entries`, `wins`, `weekly_actions`, `xp_events`… La relación proyecto–área vive aquí (`area_projects`).
- **Con GradualHQ Kanban**: el % de un objetivo automático sale de las tarjetas archivadas (`card.progress_changed`); las acciones semanales vinculadas se sincronizan por `card.updated`/`card.deleted` y por el comando firmado `cards/action-sync`; publica `goal.upserted` y `goal.deleted`. Sin Kanban degrada a los últimos valores conocidos.
- **Tareas programadas**: archivado semanal de acciones (domingo 00:00 UTC) y fotos semanales de las áreas (lunes 00:10).

**Cliente**: Áreas, objetivos, semana, hábitos, diario, logros y ranking. Expone `./Routes` (`createRoutes(session)`) para que GradualHQ lo monte, y trae su propio login para el modo autónomo (`config.json` en runtime: `gradualhqApiUrl`, `apiUrl`).

## Puesta en marcha (desarrollo)

> **Recomendado:** usa la puesta en marcha única del host (`../gradualhq/README.md` → `scripts/setup.ps1` y luego `scripts/dev-all.ps1`): compila los contratos, instala las cuatro apps y crea los `server/.env` con la misma clave y el mismo secreto.
>
> Para iniciar sesión, también en modo autónomo (`http://localhost:4203`), GradualHQ tiene que estar en marcha (`:3000`): las credenciales y la sesión son suyas, y aquí se reutilizan sin volver a pedir login. Este `server/.env` necesita la **misma** `JWT_PUBLIC_KEY` y el **mismo** `GRADUALHQ_EVENTS_SECRET` que `../gradualhq/server/.env`; si no coinciden, las llamadas responden 401/403. Usa siempre `localhost`, no `127.0.0.1`.

```bash
# Requisitos: Node 22.22.3+ o 24.15+, acceso a la base común de desarrollo (ver README del host), y el repositorio gradualhq-contracts clonado como hermano de esta carpeta
(cd ../gradualhq-contracts && npm ci && npm run build)

cd server
cp .env.example .env        # rellenar (JWT_PUBLIC_KEY, GRADUALHQ_EVENTS_SECRET, DATABASE_URL…)
npm ci
npm run dev                 # crea la base si no existe y aplica las migraciones

cd ../client
npm ci
npm start
```
En desarrollo se usa `gradualhq_habitu_env` (se crea sola si no existe); en producción, `gradualhq_habitu` debe existir de antemano.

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
`GET /health` responde `{ "app": "GradualHQ Habitu" }` (clave de AGHFailover: `gradualhq-habitu`).

## Alta en GradualHQ
En desarrollo, GradualHQ da de alta esta app en su catálogo al arrancar (idempotente). Para repetirlo a mano o con otras URL, desde `../gradualhq/server`: `npm run seed:catalog`.
