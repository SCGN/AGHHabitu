# Mapa de Contexto del Repositorio

## Resumen del Proyecto
GradualHQ Habitu es la aplicación y satélite MFE (Micro-Frontend) de desarrollo personal del ecosistema GradualHQ.
Gestiona áreas de vida, objetivos, hábitos, acciones semanales, diario personal, logros y gamificación basada en XP y rangos.
Se integra de forma bidireccional mediante eventos y sincronización de tarjetas/proyectos con GradualHQ Kanban.

## Stack y Versiones
- **Cliente**: Angular v22.1, Native Federation (`@angular-architects/native-federation`), RxJS v7.8, Vitest v4.0, TypeScript v6.0.
- **Servidor**: Fastify v4.27, TypeScript v5.4, Prisma ORM v5.14, PostgreSQL (`pg` + `embedded-postgres`), Node Cron v4.6, Zod v3.23, `@gradualhq/contracts`.
- **Ejecución**: Node.js / npm 11.17.

## Comandos Verificados
- **Cliente** (`/client`):
  - Build: `npm run build`
  - Test: `npm test`
  - Run: `npm start`
- **Servidor** (`/server`):
  - Build: `npm run build` (`prisma generate && tsc`)
  - Typecheck: `npm run typecheck`
  - Test: `npm test` (`tsx --test --test-concurrency=1 "src/**/*.test.ts"`)
  - Dev: `npm run dev`
  - Run: `npm start`
- **QA Global**:
  - `pwsh -File .\run-qa.ps1 -TargetDir (Get-Item .\client).FullName`
  - `pwsh -File .\run-qa.ps1 -TargetDir (Get-Item .\server).FullName`

## Mapa de Carpetas
- `client/`: Satélite frontend Angular (MFE Native Federation).
  - `src/app/core/`: Servicios globales (sesión, API REST client, capacidades, semana).
  - `src/app/features/growth/`: Componentes de UI de Crecimiento (áreas, objetivos, hábitos, acciones, diario, ranking, logros).
  - `src/app/remote-entry/`: Punto de entrada expuesto por Native Federation.
- `server/`: Backend API REST Fastify.
  - `src/config/`: Configuración y variables de entorno.
  - `src/middleware/`: Middlewares de autenticación JWT (`auth-middleware.ts`) y contexto de organización (`org-middleware.ts`).
  - `src/events/`: Manejo de webhooks/eventos sincronizados desde Kanban (`handlers.ts`).
  - `src/modules/`: Módulos de dominio (`areas`, `goals`, `habits`, `journal`, `weekly-actions`, `wins`, `xp`, `area-snapshots`, `growth-export`, `insights`, `internal`, `projects`).
  - `src/shared/`: Instancia de Prisma, reglas de permisos/capacidades, enlaces Kanban y utilidades compartidas.
  - `prisma/`: Esquema de datos (`schema.prisma`) y migraciones PostgreSQL.

## Capas y Flujo de Peticiones
1. **HTTP Client** (`client/src/app/core/habitu-api.ts`) -> **Fastify Server** (`server/src/app.ts`).
2. **Middlewares**: `auth-middleware.ts` valida el JWT de Flowbase -> `org-middleware.ts` inyecta la organización activa (`orgId`).
3. **Rutado y Validación**: Router (`modules/*/*.routes.ts`) -> Validación Zod (`modules/*/*.validation.ts`).
4. **Negocio e Integración**: Controller (`modules/*/*.controller.ts`) -> Service (`modules/*/*.service.ts`) -> Prisma Client (`shared/database/prisma.ts`) -> PostgreSQL.
5. **Eventos Kanban**: Webhook endpoint (`events/handlers.ts`) procesa eventos firmados (`card.progress_changed`, `card.updated`, `card.deleted`, `project.purged`), deduplicando con `processedEvent`.

## Archivos Clave
- `client/src/main.ts:1` — Arranque aplicación Angular cliente.
- `client/src/app/remote-entry/entry.ts:1` — Entrada MFE Native Federation.
- `client/src/app/core/session.ts:1` — Gestión de estado de sesión y autenticación.
- `client/src/app/core/habitu-api.ts:1` — Cliente HTTP y peticiones a la API REST.
- `server/src/server.ts:1` — Punto de entrada del servidor Fastify.
- `server/src/app.ts:1` — Configuración de plugins, middlewares y registro de rutas.
- `server/src/middleware/auth-middleware.ts:1` — Verificación de tokens de autenticación JWT.
- `server/src/events/handlers.ts:1` — Recepción y procesado de eventos webhooks de Kanban.
- `server/src/modules/xp/xp-rules.ts:1` — Lógica y algoritmos de gamificación (XP, hitos, rangos).
- `server/prisma/schema.prisma:1` — Modelo de datos de entidades en Prisma.

## Convenciones Detectadas
- **Nomenclatura**: kebab-case para archivos y carpetas, camelCase para métodos/variables.
- **Estructura Backend**: Módulos aislados en `server/src/modules/` con patrón Routes-Validation-Controller-Service.
- **Estructura Frontend**: Componentes standalone Angular con RxJS y servicios inyectables en `core/`.
- **Estrategia de Test**: Vitest (`.spec.ts`) en cliente; runner nativo de Node.js (`.test.ts` con `tsx` y PostgreSQL embebido) en servidor.
- **Multi-tenancy y RBAC**: Filtrado estricto por `orgId` en todas las consultas y comprobación de capacidades por rol.

## Deuda y Zonas Frágiles
- **Warning de Vitest en Builder Angular**: Advertencia en cliente al usar `@angular-architects/native-federation:build` con el ejecutor de tests unitarios.
- **Contratos Locales**: Dependencia de paquetes locales `@gradualhq/contracts` mediante `file:../../gradualhq-contracts`.

## Huecos
- No se han ejecutado pruebas de integración UI end-to-end con el servidor Flowbase de autenticación remoto.

---
**Fecha**: 2026-09-30 | **Commit**: `0595a53`
