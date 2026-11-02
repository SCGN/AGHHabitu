# Plan — Correcciones de autorización (Habitu)

Fuente: `audit/auditoria-autorizacion-habitu.md` (secciones 7 y 7.1). Estado: **hecho** (server). Cliente Angular no tocado.

## Fase 1 (hecha)
- Migración `20261102000000_personal_ownership` + `UserId` en diario, hábitos y logros; filas antiguas al creador del área, el resto sin dueño (solo export de administradores).
- `shared/actor.ts` y `shared/resource-access.ts`: ACL `project:`/`area:`/`goal:`, propiedad (creador o regla `edit` explícita), bypass de administradores.
- Aislamiento por organización en wins, `kanban-links`, acciones semanales; zod (fechas, topes).
- Tests: `authorization.integration.test.ts` (14).

## Fase 2 (hecha) — contrato 1.1.0 del host
- Copia re-fijada (`contracts/access.ts`, `openapi/platform.json`); cliente de acceso con `resolveProjects` (rol y acciones).
- Acciones de proyecto como segunda condición en objetivos, KR, wins y acciones semanales; admin de proyecto gestiona su proyecto.
- H-08 (sin `caps` → sin capacidades), H-11, H-12 (`TRUST_PROXY`), H-13, H-14; `inbound.ts` con `release` y reintento.
- Tests: `authorization.projects.integration.test.ts` (10). Suite 88/88, `tsc --noEmit` limpio. Pruebas fallan sin el código (stash).

## Pendiente
1. `actorId` en `card-state` (contrato: host + Kanban + Habitu).
2. Recorte de la matriz de `user`: descartado en Habitu (rompe el uso personal); si se quisiera, es decisión y cambio del host.
3. H-10 (ranking visible a viewer/customer): decisión de producto.
4. Cliente Angular: gestionar 403 `OWNERSHIP_REQUIRED`/`PROJECT_ACTION_REQUIRED` y 404 por ACL; ocultar acciones no permitidas.
5. `POST /weekly-actions/archive` archiva toda la organización con `journal.write` (no auditado).

## Independencia y manual de la API (hecho)
- `audit/verificacion-independencia-habitu.md`: sin acoplamientos directos (0 imports fuera del repo, BD propia, solo HTTP).
- Backend `modules/api-manual` (routes/controller/service/content): `GET /api/v1/organizations/:orgSlug/api-manual`, solo owner (`requireOrgOwner`, 403 `OWNER_REQUIRED`); la capacidad de cada ruta se lee de la política real. Tabla de rutas registradas (`app.registeredRoutes`) para el test guarda.
- Tests `api-manual.integration.test.ts`: 403 a admin/miembro/viewer, 200 al owner, guarda de rutas documentadas, sin secretos. Server 91/91.
- Frontend: Ajustes (`settings/`) y «Manual de la API» solo owner (ruta con `ownerGuard`, enlace condicionado); botón copiar, filtro, tokens/modo oscuro. `settings.spec.ts`; client 52/52 y `ng build` en verde. El contenido no está en el bundle.
- Pendiente: mantener `api-manual.content.ts` al añadir rutas (el test guarda lo exige).
