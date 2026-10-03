# Arquitectura de GradualHQ Habitu

## Visión General
GradualHQ Habitu es un módulo satélite de desarrollo personal y crecimiento (metas, áreas, hábitos, diario, logros y XP) estructurado como un sistema distribuido autónomo pero integrado en la plataforma GradualHQ.

```
┌─────────────────────────────────────────────────────────────────┐
│                    GradualHQ Host / Standalone                  │
└────────────────────────────────┬────────────────────────────────┘
                                 │ HTTP (JWT RS256) / Native Federation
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

### 1. Despliegue Híbrido: Native Federation + SPA Autónoma
- **Decisión**: El cliente Angular se empaqueta como Micro-Frontend (MFE) mediante `@angular-architects/native-federation` exportando `./Routes`, permitiendo también su ejecución como SPA autónoma (`main.ts`).
- **Por qué**: Garantiza independencia de ciclo de despliegue respecto al Host GradualHQ sin duplicar código ni reescribir la interfaz.

### 2. Autenticación Delegada e Identidad sin Persistencia Local de Usuarios
- **Decisión**: Las credenciales residen en el backend central de GradualHQ (`/auth/login`). Habitu verifica tokens JWT firmados asimétricamente (RS256 con `aud = gradualhq-habitu`) usando las claves públicas del JWKS del host (`HOST_BASE_URL/.well-known/jwks.json`).
- **Por qué**: Evita la duplicación de cuentas, hash de contraseñas y brechas de seguridad distribuida entre microservicios.

### 3. Aislamiento de Base de Datos y Multi-Tenancy
- **Decisión**: Base de datos PostgreSQL independiente (`gradualhq_habitu`) administrada con Prisma ORM. Todas las entidades de negocio incluyen `org_id` y se filtran mediante `org-middleware.ts`.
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
