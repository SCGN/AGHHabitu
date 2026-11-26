# Cierre — identidad propia en AGHKanban y AGHHabitu (2026-11-26)

Auditoría de partida: `audit/auditoria-migracion-identidad-kanban-habitu.md` · Plan: `plans/2026-11-26-migracion-kanban-habitu.md` · Ramas `feat/identidad-propia` en `../gradualhq-kanban` y `../gradualhq-habitu` (sin `git push`).

## Resultado verificado
| | Kanban | Habitu |
|---|---|---|
| Servidor (tests, PostgreSQL embebido) | 178/178 (89 originales + 83 de identidad portados + 6 propios) | 180/180 (96 originales + 78 portados + 6 propios) |
| Cliente (Vitest) | 312/312 | 85/85 |
| `tsc` servidor / `ng build` | limpios | limpios |
| Recorrido real contra el servidor (39 comprobaciones: login, refresh rotado, MFA, Google simulado en tests, cambio de contraseña, API de la app con el token propio, aislamiento) | 39/39 | 39/39 |
| BD de desarrollo | `agh_kanban_dev` (migraciones `iam_identity` y `project_origin`) | `agh_habitu_dev` (migración `iam_identity`) |

## Qué se hizo (igual que en Document, adaptado a cada app)
- **Cliente**: sin federación ni modo embebido (`remote-entry`, `federation.config.mjs`, `manifest.json`, pantalla «standalone»); pantallas de acceso, registro (con repetir contraseña), recuperación, MFA, Google, menú de usuario ARIA, ajustes (perfil, apariencia con 13 temas, seguridad, cuenta, privacidad), pie legal; `app.routes.ts`/`*.routes.ts`; sesión propia `IamSession`.
- **Servidor**: módulo `iam` (Argon2id, JWT RS256 propio con JWKS, refresh rotado con detección de reutilización, MFA TOTP, privacidad con baja en dos fases, Google OAuth, SMTP + Infisical, HIBP, tope de reautenticación). `authenticate` compuesto: emisor propio (claves locales + confirmación de usuario, cuenta y rol en la BD en cada petición) o, si hay `HOST_BASE_URL`, tokens del host. Sin host, `createStandaloneKit()` (sin llamadas al host) y `requireOrg` real.
- **Acceso por rol** (`Actor.local`): administrador todo, `user` edita, `viewer` solo ve; el token lleva `caps` explícitas (Habitu falla cerrado, así que también los administradores).
- **Kanban**: proyectos locales (`ProjectRef.Origin`, `POST/PATCH /projects`) con tablero por defecto; botón «Crear proyecto» en la UI.
- **Renombrado**: paquetes `agh-kanban`, `agh-habitu` (+ `-server`), proyecto Angular, apps AGHKanban/AGHHabitu, bases `agh_kanban[_dev]` / `agh_habitu[_dev]` (guion bajo), tests, README, ARCHITECTURE, `.env.example`. **Se conserva el contrato**: `APP_KEY` (`gradualhq-kanban`/`gradualhq-habitu`), cabeceras `x-gradualhq-*`, variables `GRADUALHQ_*`, `openapi/platform.json`.
- **Arranque**: F5 «servidores + navegador normal (acceso con Google)» (Google rechaza navegadores lanzados con depurador), `dev:run`, generación condicional de Prisma, `free-ports` sin el host.
- Mejora colateral en Kanban: las pruebas del selector de fechas fijan «hoy» (dependían del mes actual).

## Hallazgo importante de la verificación real
Con `HOST_BASE_URL` vacío (producción sin host) el kit sin host dejaba `requireOrg` como no-op y toda ruta de organización respondía 401/500, mientras los tests (que siempre usaban host) pasaban. Corregido (`createRequireOrg()`), y los tests de identidad de cada app se ejecutan ahora **sin host** (`bootstrap({ hostless: true })`).

## No hecho / decisiones abiertas
- **Sin ámbito multi-aplicación (ADR 0001)** en Kanban/Habitu: una instalación = una aplicación local; GradualHQ sigue conectándose por el kit de host existente (tokens del host + firma v2) pero no se ha portado el registro de aplicaciones cliente (`connected_apps`, `AppId` por tabla).
- **Kanban↔Habitu siguen llamándose por el relay del host** (`kit.relay`); sin host degradan en silencio (como ya hacían). La llamada directa entre ambas queda pendiente.
- **Habitu**: el catálogo de proyectos (`ProjectRef`) sigue alimentándose solo desde el host; sin host está vacío (los proyectos son opcionales para las áreas).
- Sin migrar usuarios ni datos de las bases antiguas (`gradualhq_*_env`, intactas).
- Pendiente como en Document: el secreto `GOOGLE_CLIENT_SECRET` en Infisical (el botón avisa de que no está configurado hasta entonces), borrado de datos de cuentas purgadas, revocación inmediata del token en la API tras expulsar (resuelta aquí por la confirmación en BD), panel del Owner, cambio de correo, passkeys.
- Los servidores que quedaron en marcha de esta sesión (3001/3003 con código antiguo; 3011/3013 con el nuevo) se liberan con F5.
