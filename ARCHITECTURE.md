# Arquitectura de AGHHabitu

## Visión General
AGHHabitu es un módulo satélite de desarrollo personal y crecimiento (metas, áreas, hábitos, diario, logros y XP) estructurado como un sistema distribuido autónomo pero integrado en la plataforma GradualHQ.

```
┌─────────────────────────────────────────────────────────────────┐
│                    GradualHQ Host / Standalone                  │
└────────────────────────────────┬────────────────────────────────┘
                                 │ HTTP (JWT RS256 propio)
┌────────────────────────────────▼────────────────────────────────┐
│                       Habitu Client (Angular)                   │
└────────────────────────────────┬────────────────────────────────┘
                                 │ REST API (JSON)
┌────────────────────────────────▼────────────────────────────────┐
│                       Habitu Server (Fastify)                   │
└──────┬─────────────────────────┬─────────────────────────┬──────┘
       │                         │                         │
┌──────▼────────┐        ┌───────▼───────┐        ┌────────▼───────┐
│ PostgreSQL DB │        │ Cron Scheduler│        │ Kanban Sync    │
└───────────────┘        └───────────────┘        └────────────────┘
```

## Decisiones Arquitectónicas y Justificación

### 1. SPA independiente
- **Decisión**: el cliente Angular es una SPA única (sin federación); las rutas de la app y las de acceso viven en `app.routes.ts`.
- **Por qué**: una sola forma de ejecutarse, sin dependencia del ciclo de despliegue del host.

### 2. Identidad propia
- **Decisión**: tablas `iam_*` (usuarios, cuentas, miembros, sesiones, MFA…), tokens RS256 propios (emisor `aghhabitu-iam`, audiencia = clave de la app), refresh rotado y confirmación del usuario, la cuenta y el rol en la base de datos en cada petición. Sin host (`HOST_BASE_URL` vacío) el kit de plataforma es local; con host se aceptan además sus tokens.
- **Por qué**: la aplicación funciona sola y GradualHQ pasa a ser un cliente más por API.

### 3. Aislamiento de Base de Datos y Multi-Tenancy
- **Decisión**: Base de datos PostgreSQL independiente (`agh_habitu` / `agh_habitu_dev`) administrada con Prisma ORM. Todas las entidades de negocio incluyen `org_id` y se filtran mediante `org-middleware.ts`.
- **Por qué**: Asegura el aislamiento de datos entre empresas/organizaciones y previene fugas de información inter-tenant a nivel de middleware.

### 4. Integración Event-Driven y Resiliencia con Kanban
- **Decisión**: Los cambios de tarjetas en Kanban desencadenan webhooks firmados (`card.progress_changed`, `card.updated`, `card.deleted`, `project.purged`). Se procesan de forma idempotente con `processedEvent`.
- **Por qué**: Evita bloqueos síncronos entre servicios. Si Kanban cae, Habitu degrada elegantemente utilizando los últimos valores locales conocidos.

### 5. Gamificación Basada en Reglas Puras
- **Decisión**: Cálculo de XP y Rangos desacoplado en funciones puras (`modules/xp/xp-rules.ts`).
- **Por qué**: Permite probar exhaustivamente las fórmulas de hitos (25%, 50%, 75%, 100%) y requisitos de diversidad de proyectos sin dependencias de base de datos ni efectos secundarios.

## Flujo de Datos

1. **Petición HTTP**: Pasa por `auth-middleware.ts` (validador JWT RS256) -> `org-middleware.ts` (inyecta `orgId`).
2. **Capa de Control**: Router Zod -> Controller -> Service -> Prisma Client -> PostgreSQL.
3. **Eventos Entrantes**: Signature Validator -> Webhook Handler -> Audit Log (`processedEvent`) -> Service Update.
