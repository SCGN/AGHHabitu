# Auditoría de autorización — GradualHQ Habitu (satélite)

Fecha: 2026-11-02 · Modo: AUDITAR (solo lectura; no se ha modificado código del repo) · Repo: `gradualhq-habitu` (árbol limpio, HEAD `d752644`).
Leído: `AGENTS.md`, `.agents/rules/project-rules.md`, `audit/context-map.md` (2026-09-30), `ARCHITECTURE.md`, auditoría RBAC del host, `server/src/**` completo salvo cliente Angular. Contraste de lectura con `gradualhq-kanban/server/src/modules/internal/internal.routes.ts` (solo lectura).
Verificación: los escenarios marcados **[verificado]** se ejecutaron con el arnés del propio repo (PostgreSQL embebido, host y Kanban simulados) mediante un test desechable fuera del repo (scratchpad). El repo no se tocó.

## 1. Resumen ejecutivo

La **frontera de la app es sólida**: token RS256 con `aud` y org de claims, política de capacidades central que hace fallar el arranque si una ruta de escritura no tiene regla, rutas `/internal/*` y eventos con firma v2 + nonce, consultas por id acotadas por `OrgId` en todos los módulos y fallo cerrado (503) si el host de permisos cae. Lo que **no existe** es todo lo que va por debajo de "es miembro de la organización":

- Los datos personales (diario, hábitos, check-ins, logros) **no tienen dueño** (ninguna columna `UserId`): cualquier miembro lee, edita y borra los de cualquiera, y cualquier rol con `growth.view` (incl. Interesados/Clientes) exporta el diario de toda la organización.
- La **ACL por usuario del host** (`project:`, `area:`, `goal:`) solo se consulta en `GET /projects`. En el resto de rutas se ignora.
- El mapeo Owner/Admin/User no se puede expresar: todos los miembros no admin reciben por defecto `area.manage`, `goal.manage`, `habit.manage`, `journal.write`, `win.create` sobre **toda** la organización.
- Cero tests de autorización más allá de 401/403 de token y un caso de capacidad.

## 2. Qué está bien (verificado, sin hallazgo)

| Criterio | Evidencia |
|---|---|
| (a) Política declarada en el servidor | `app.ts:60` registra `registerCapabilityPolicy` antes de las rutas; `platform/capabilities.ts` (hook `onRoute`) exige regla para toda ruta de escritura bajo `/organizations/:orgSlug` y `growth.view` para todo GET. Las 11 familias de rutas montan `authenticate` + `requireOrg` como hooks. Ningún endpoint depende solo de la UI. Test de arranque en `platform.conformance.integration.test.ts:71`. |
| (b) Aislamiento por organización | Toda consulta por id de área, objetivo, KR, hábito, check-in, diario, acción semanal, win y snapshot lleva `OrgId` (p. ej. `areas.service.ts:30,58,73,85,97`; `goals.service.ts:128,192,301`; `habits.service.ts:51,70,77`; `journal.service.ts:65,75`). `requireProject` (`shared/projects.ts:34-46`) responde 404 igual para "no existe" y "es de otra org" (cubierto por test). Los KR se acotan por `Goal.OrgId` (`goals.service.ts` update/delete KR). `/internal/goals/lookup` filtra por `orgId` del cuerpo firmado. |
| (c) Falla cerrado | `access-client.ts:43` lanza 503 si el host no responde, sin conceder por defecto; `level ?? 'none'`. Token sin org/rol → 403 (`auth.ts` `requireOrg`). `caps: []` → 403 en GET [verificado]. |
| (e) Contratos entre apps | Sin FK a Kanban/Document: `CardId`, `ParentCardId`, `ProjectId` son texto (`schema.prisma:3`). `/internal/goals/lookup` y `/internal/events` pasan por `verifyFromHost` (appId = host, `keyVersion`, HMAC v2 sobre método+ruta+nonce+hash del cuerpo, `timingSafeEqual`, ventana 5 min, nonce atómico en BD). Firma v1 y otras apps rechazadas (tests). Idempotencia de eventos por `processedEvent`. Kanban autoriza al **actor** en `action-sync` (`cardLevels` exige `edit`), lo que cierra el vector de escritura vía `parentCardId`. |
| (f) Errores | `errorHandler` global; 500 genérico sin stack ni `err.message`; ningún `try/catch` devuelve el mensaje. Zod en todos los controllers de módulos (cuerpo y query). SQL solo vía Prisma. Rate-limit presente. |

## 3. Hallazgos

### H-01 [CRÍTICO] Diario, hábitos, check-ins y logros sin propietario: lectura, edición, borrado y exportación entre usuarios
- Categoría: seguridad / privacidad (cross-user dentro de la organización). Esfuerzo: medio.
- Archivos: `prisma/schema.prisma:273-287` (`JournalEntry` sin `UserId`), `:227-245` (`Habit`), `:247-256` (`HabitCheckin`), `:109-124` (`Win`); `journal.service.ts:17-35,65,75`; `habits.service.ts:13-27,51,70,76-92`; `growth-export.service.ts:4-16`; `growth-export.routes.ts:10`.
- Escenarios **[verificado]**:
  1. Ana (`role member`) crea `POST /journal {content:"SECRETO DE ANA"}`. Bob (`member`) hace `GET /organizations/acme/journal` → 200 con "SECRETO DE ANA". `DELETE /journal/:id` de Bob → 200 (borrado lógico del diario de Ana). Idem `PATCH`.
  2. Un usuario con rol de app `viewer`/`customer` (solo `growth.view`) hace `GET /growth/export` → 200 con **todas** las entradas de diario, hábitos y check-ins de la organización (el rol "Interesados/Clientes" externo incluido).
  3. Bob hace `POST /habits/:habitId/checkins` sobre el hábito de Ana → 200 y además acredita/revoca XP en el área de Ana (`habits.service.ts:90-92`).
- Causa raíz: el modelo trata Habitu como espacio compartido por organización, pero el producto lo define como "diario personal" y el criterio de la plataforma exige que datos personales de un usuario no sean visibles a otro. `req.user.id` solo llega a `AreaService.create` (`CreatedById`) y a `weekly-actions.update` (actor Kanban); el resto de servicios ni lo recibe.
- Propuesta mínima: columna `UserId` (+ índice) en `JournalEntry`, `Habit`, `Win` (y filtro por `Habit.UserId` en check-ins); todos los `where` pasan `{ OrgId, UserId }`; `growth/export` exporta solo lo del solicitante (o exige admin de org para el volcado completo); migración que asigne el dueño de las filas existentes (decisión de producto: `Area.CreatedById` es la mejor pista disponible). Tests: Bob no ve/edita/borra lo de Ana (404).
- Si el producto decide que diario/hábitos son compartidos por diseño, el export completo y la exposición a `viewer`/`customer` siguen siendo un hallazgo ALTO.

### H-02 [ALTO] La ACL por usuario/proyecto/área/objetivo del host no se aplica fuera de `GET /projects`
- Categoría: seguridad (criterio d). Esfuerzo: medio.
- Archivos: único uso de `access.*` en `projects/projects.routes.ts:36-40`; sin uso en `goals.service.ts:100-101` (filtro `projectId`), `areas.service.ts:12-27,29-42,84-94`, `insights.routes.ts:15-41` (`/search`, `/metrics/summary?projectId=`), `goals.service.ts:140-168`; `platform/contracts/capabilities.ts:118-119` declara `area:` y `goal:` como recursos ACL de Habitu y nadie los consulta.
- Escenario **[verificado]**: el Admin pone `project:P = none` a Eve en el host. `GET /projects` de Eve → `[]` (correcto). Pero `GET /goals?projectId=P` → 200 con los objetivos de P; `POST /areas/:areaId/projects {projectId:P}` → 200 y `GET /areas/:areaId` devuelve nombre/color/slug de P. Con una regla `area:A = none` o `goal:G = none` en el host, `GET /areas`, `GET /areas/A` y `GET /goals/G` siguen devolviendo A/G (**[verificado por lectura]**: no existe ninguna llamada a `access.resolve` con `area:`/`goal:`).
- Causa raíz: la integración de ACL se hizo solo para el selector de proyectos; las capacidades (`growth.view`, `*.manage`) están firmadas en el token, pero la autorización por recurso quedó sin cablear.
- Propuesta mínima: un helper único en `shared/` (equivalente al `shared/access` de Kanban) que, para no-admins de org, filtre listados con `resolveMany` y exija `edit` para escritura en `getById`, `update`, `delete`, `assignProject`, creación de objetivo con `projectId`, `/metrics/summary` y `/search`. Visible para admins y owner (`isOrgAdmin`) como bypass. Reutiliza el 503 fail-closed ya existente. Afecta solo a este repo (el host ya resuelve `area:`/`goal:`).

### H-03 [ALTO] Roles por defecto con CRUD total sobre la organización y sin comprobación de autoría; "Admin de proyecto" y "User con ACL" no son expresables
- Categoría: arquitectura / seguridad (criterio d). Esfuerzo: medio.
- Archivos: `platform/contracts/capabilities.ts:80-85` (`developer` y `user` reciben `area.manage, goal.manage, habit.manage, journal.write, win.create`), `:99-102` (todo no-admin sin rol asignado es `developer`); `shared/capability-policy.ts:12-39`; `areas.service.ts:72-81` (`delete` recibe `userId` y no lo usa); `areas.service.ts:57-70`; `goals.service.ts` (update/delete sin dueño).
- Escenarios **[verificado]**: Bob (`member`, sin ninguna concesión) hace `DELETE /areas/:areaId` sobre el área de Ana → 200 (borrado lógico + desvincula todos sus proyectos). `PATCH /goals/:id` y `DELETE /goals/:id` ajenos → 200 y publican `goal.upserted`/`goal.deleted` a Kanban.
- Causa raíz: la plataforma define User = "solo lo concedido individualmente por el Admin", pero en Habitu los roles por defecto conceden gestión plena y el servidor no mira autoría ni ACL (H-02). El Admin **de proyecto** (`ProjectMember.Role='admin'`) no llega al satélite: el token solo lleva el rol de organización, así que "CRUD sobre su proyecto" no es posible y quien no es admin de org queda o sin nada o con todo.
- Propuesta mínima: (1) matriz por defecto de `user` sin `area.manage`/`goal.manage` (solo `growth.view`, `habit.manage`, `journal.write`, `win.create` sobre lo propio; cambio de contrato = empezar por el host, `spec:build`/`spec:check`, re-fijar copia en los 3 satélites); (2) escrituras sobre áreas/objetivos ajenos exigen `isOrgAdmin` o ACL `edit` (H-02); (3) decidir con el host cómo viaja el rol de proyecto (claim o consulta `project:`). Declarar repos afectados: host, kanban, document (contrato).

### H-04 [MEDIO] `PUT /wins/:winId` acepta `areaId` de otra organización y devuelve sus datos
- Categoría: seguridad (cross-tenant, IDOR de lectura). Esfuerzo: bajo.
- Archivo: `wins.service.ts:77` (`data.AreaId = input.areaId` sin validar), respuesta con `include Area{Name,Color,Icon}` (`:79-83`); `wins.validation.ts` solo exige UUID.
- Escenario **[verificado]**: usuario de la org A conoce el UUID de un área de la org B → `PUT /wins/<winA> {areaId:<areaB>}` → 200 con `Area: {Name:"AREA AJENA SECRETA", Color:"#112233"}`. El win de A queda enlazado a un área de B y el nombre/icono/color se sirve en `GET /wins` de A. (`create` sí valida: 404, `wins.service.ts:34-38`.)
- Explotabilidad: requiere el UUID ajeno (no enumerable); por eso MEDIO.
- Propuesta: replicar el `findFirst({Id, OrgId, DeletedAt:null})` de `create` en `update`.

### H-05 [MEDIO] `POST /wins` acepta `goalId` ajeno; al borrar el win se escribe sobre el objetivo de otra organización
- Categoría: seguridad (cross-tenant, escritura). Esfuerzo: bajo.
- Archivos: `wins.service.ts:46` (`GoalId: input.goalId` sin validar org; solo se valida el área), `:95` → `kanban-links.ts:15` (`goal.findMany({Id in goalIds})` **sin `OrgId`**) y `:24` (`goal.update({Id})`).
- Escenario **[verificado]**: A crea `POST /wins {cardTitle:"x", goalId:<goal de org B con ArchivedCards=7>}` → 201. `DELETE /wins/<id>` → 200 y `ArchivedCards` del objetivo de B pasa de 7 a 0 (Kanban solo conoce las tarjetas de la org de la petición y devuelve `archived:0`). Corrompe el contador cacheado de B hasta su siguiente refresco.
- Propuesta: validar `goalId` con `OrgId` en `WinService.create` y añadir `OrgId` al `where` de `archivedCounts`/`update` en `kanban-links.ts`.

### H-06 [MEDIO] `parentCardId` y `cardId` de subtareas arbitrarios filtran datos de Kanban saltándose su ACL
- Categoría: seguridad (IDOR de lectura entre Habitu y Kanban). Esfuerzo: bajo.
- Archivos: `weekly-actions.service.ts:50` (guarda `ParentCardId` sin comprobarlo) y `:72`; `:28-32` (`cardStates(orgId, missing)` rellena `ProjectName` desde Kanban); `kanban-links.ts` `cardStates` es consulta firmada **sin usuario**; `goals.service.ts` `attachComputedFields` (`cardStates(subtaskCardIds)`) y `goals.validation.ts` `subtaskSchema.cardId`.
- Escenario **[verificado]**: Eve crea `POST /weekly-actions {parentCardId:<tarjeta en proyecto sin acceso para Eve>}` (sin `projectName`) y `GET /weekly-actions?weekNumber=..&year=..` → `ProjectName: "PROYECTO CONFIDENCIAL"`. Con `PATCH /goals/:id {subtasks:[{cardId:<tarjeta>}]}` obtiene además el % de avance de esa tarjeta. Las **escrituras** están protegidas (Kanban comprueba `edit` del actor); las lecturas no.
- Explotabilidad: requiere el UUID de la tarjeta.
- Propuesta: al fijar `ParentCardId`/`cardId` consultar `cardStates` y, para no-admins, comprobar acceso del actor en Kanban (nuevo campo `actorId` en `card-state`, cambio de contrato desde el host) o limitarse a no devolver `projectName`/progreso de tarjetas ajenas.

### H-07 [MEDIO] Validación zod incompleta en la frontera
- Categoría: seguridad / correctitud (criterio f). Esfuerzo: bajo.
- Archivos: `goals.validation.ts:10-11,37-38` (`startDate`/`endDate` son `z.string()`) → `goals.service.ts:178,234` (`new Date()`); `goals.validation.ts` `title`/`description` sin `.max`, `subtasks` sin límite; `areas.validation.ts` `purpose`/`icon` sin tope; `wins.validation.ts` `reflectionNote`; `weekly-actions.validation.ts` `subtasks` sin límite; `projectId` de `weekly-actions` y `win.goalId` sin comprobar pertenencia (`weekly-actions.service.ts:51`).
- Escenarios **[verificado]**: `POST /goals {startDate:"abc"}` → 500 (`Invalid Date` llega a Prisma) en lugar de 400. `POST /goals` con `title` de 800 KB → 201 (límite efectivo = `bodyLimit` de Fastify, 1 MB). `POST /weekly-actions {projectId:<proyecto de otra org>}` → 201 (se guarda una referencia a un proyecto ajeno; sin fuga de datos).
- Propuesta: `z.coerce.date()`/`z.string().datetime()`, `.max()` en textos, `.max(n)` en arrays, `requireProject` en `weekly-actions`.

### H-08 [MEDIO] Token sin `caps` → rol `developer` (permisivo) en lugar de denegar
- Categoría: seguridad (falla cerrado). Esfuerzo: bajo.
- Archivo: `platform/contracts/capabilities.ts:109` (`caps ?? defaultCapabilities(..., implicitAppRole(orgRole))`) y `:99-102`; `contracts/auth.ts:15` (`caps` opcional).
- Escenario (por lectura): un token válido emitido por una versión del host que no firma `caps`, o un claim `caps` omitido, hace que cualquier `member` reciba `area.manage`, `goal.manage`, etc. El host actual sí firma `caps` (`app-token.service.ts`), por lo que hoy no es explotable: es una rama de compatibilidad que contradice "sin regla → denegar".
- Propuesta: tras el despliegue estable del host, exigir `caps` (token sin `caps` → 401/`TOKEN_INVALID`) o degradar a solo `growth.view`. Es cambio de contrato: empezar por el host y re-fijar los tres satélites.

### H-09 [MEDIO] Cobertura de tests de autorización insuficiente
- Categoría: calidad (criterio g). Esfuerzo: medio.
- Evidencia: `habitu.integration.test.ts` cubre 401/403 de token y org (`:53`), un caso viewer/403 (`:71`), filtro de `/projects` (`:82`) y proyecto de otra org → 404 (`:99`). `platform.conformance.integration.test.ts` cubre token/firma/503/arranque. No hay ningún test de: acceso a recursos por id de otra org (áreas, objetivos, hábitos, diario, wins, KR), aislamiento entre usuarios, ACL `none` sobre `project:`/`area:`/`goal:`, matriz rol × endpoint, `growth/export` por `viewer`, ni de la ruta interna firmada `/internal/goals/lookup` con `orgId` ajeno. Los H-01 a H-06 pasaron sin que ningún test los cazara.
- Propuesta: `authorization.integration.test.ts` con el arnés existente: matriz rol (admin/developer/user/viewer/customer) × endpoint × 200/403/404, caso cross-tenant por recurso, caso cross-user, y guarda anti-regresión que recorra las rutas registradas y falle si una no tiene regla/preHandler (reutilizando `onRoute`).

### H-10 [BAJO] `GET /xp/leaderboard` expone nombre y avatar de usuarios a cualquier rol con `growth.view`
- Archivo: `xp.service.ts:269-307` (`FullName`, `AvatarUrl`, XP total por `Area.CreatedById`). Escenario: un `customer` externo con `growth.view` obtiene la lista de empleados con su XP. Posible decisión de producto (ranking); si lo es, restringirlo a roles internos. Se anota por el criterio "datos de un usuario visibles a otro".

### H-11 [BAJO] Eventos del bus no contrastan `payload.orgId`/`event.orgId` (sospecha)
- Archivos: `events/handlers.ts:24-34` (`project.upserted` usa `payload.orgId ?? event.orgId`; `project.purged` borra por `ProjectId` sin `OrgId`), `shared/projects.ts:15-20`. Solo el host puede firmar eventos, por lo que no hay escenario externo concreto; si el host emitiera un evento con una org distinta, mutaría la copia de otra org. Propuesta: exigir `payload.orgId === event.orgId` y acotar `purged` por `OrgId` (defensa en profundidad). Efecto colateral conocido: al mover un proyecto de org (caso (c) de la auditoría del host) quedan `AreaProject`/`Goal.ProjectId` de la org antigua; `projectsByIds` (`shared/projects.ts:51`) no filtra por `OrgId` y seguiría sirviendo el proyecto en el área antigua.

### H-12 [BAJO] `trustProxy: true` + clave de rate-limit calculada antes de autenticar (sospecha)
- Archivo: `app.ts:31,46`. `keyGenerator` usa `req.user?.id` pero el plugin corre antes de `authenticate` (siempre `req.ip`), y con `trustProxy: true` un cliente que llegue directamente puede rotar `X-Forwarded-For` para multiplicar su cupo de 500/min. Sin proxy delante que sobrescriba la cabecera, el límite es eludible; no verificado en despliegue. Propuesta: `trustProxy` con la IP/salto del proxy real.

### H-13 [BAJO] El 503 de permisos devuelve el mensaje de red interno
- Archivos: `access-client.ts:43-46`, `host-client.ts:49`. Con el host caído, `GET /projects` responde `No se pudo consultar los permisos al host: <error de fetch>` (p. ej. `ECONNREFUSED host:puerto`). Propuesta: mensaje fijo hacia el cliente, detalle solo al log.

### H-14 [BAJO] Sin rastro de actividad en operaciones destructivas
- Ningún módulo llama a `kit.activity.log` (`satellite-kit.ts`). Borrar un área, objetivo o hábito de otro usuario (H-03) no deja constancia. Propuesta: registrar `delete`/`update` de área y objetivo en el ActivityLog del host.

## 4. Tabla resumen

| ID | Sev. | Hallazgo | Archivo principal | Estado | Esfuerzo |
|---|---|---|---|---|---|
| H-01 | CRÍTICO | Diario/hábitos/check-ins sin dueño; export completo para cualquier `growth.view` | `schema.prisma:273`, `journal.service.ts:17`, `growth-export.service.ts:4` | verificado | medio |
| H-02 | ALTO | ACL `project:`/`area:`/`goal:` solo aplicada en `/projects` | `goals.service.ts:100`, `areas.service.ts:12`, `insights.routes.ts:33` | verificado | medio |
| H-03 | ALTO | Rol por defecto con CRUD total y sin autoría; Admin de proyecto/User-ACL no expresables | `capabilities.ts:80`, `areas.service.ts:72` | verificado | medio |
| H-04 | MEDIO | `PUT /wins/:id` acepta `areaId` de otra org y lo devuelve | `wins.service.ts:77` | verificado | bajo |
| H-05 | MEDIO | `POST /wins` con `goalId` ajeno → escritura cross-tenant al borrar | `wins.service.ts:46`, `kanban-links.ts:15,24` | verificado | bajo |
| H-06 | MEDIO | `parentCardId`/`cardId` arbitrarios filtran datos de Kanban sin ACL | `weekly-actions.service.ts:28,50` | verificado | bajo |
| H-07 | MEDIO | Zod incompleto: fechas → 500, textos/arrays sin tope | `goals.validation.ts:10,37` | verificado | bajo |
| H-08 | MEDIO | `caps` ausente → rol `developer` | `capabilities.ts:109` | lectura | bajo |
| H-09 | MEDIO | Sin tests de autorización cross-tenant/cross-user/ACL/matriz | `habitu.integration.test.ts` | lectura | medio |
| H-10 | BAJO | Leaderboard expone nombres/avatares | `xp.service.ts:269` | lectura | bajo |
| H-11 | BAJO | Eventos sin contrastar `orgId` | `handlers.ts:24` | sospecha | bajo |
| H-12 | BAJO | `trustProxy:true` + rate-limit por IP | `app.ts:31,46` | sospecha | bajo |
| H-13 | BAJO | 503 filtra error de red interno | `access-client.ts:43` | lectura | bajo |
| H-14 | BAJO | Sin ActivityLog en borrados | `satellite-kit.ts` | lectura | bajo |

Recuento: CRÍTICO 1 · ALTO 2 · MEDIO 6 · BAJO 5 (14 en total; 2 son sospecha).

## 5. Las 3 acciones de mayor retorno

1. **Dueño de los datos personales (H-01)**: `UserId` en `JournalEntry`/`Habit`/`Win`, filtro `{OrgId, UserId}` en todos los servicios, export acotado al solicitante o a admin. Cierra el único hallazgo crítico y la mayor parte de H-03 en lectura.
2. **Una sola función de autorización por recurso (H-02 + H-03)**: helper en `shared/` basado en `access.resolveMany` (+ bypass `isOrgAdmin`) aplicado a áreas, objetivos, proyectos asignados, `/metrics` y `/search`; recortar la matriz por defecto de `user` en el host. Hace efectivo Owner/Admin/User + ACL por usuario.
3. **Suite `authorization.integration.test.ts` + parches de una línea (H-09, H-04, H-05, H-07)**: matriz rol × endpoint, cross-tenant y cross-user con el arnés existente, y en el mismo cambio validar `areaId`/`goalId`/`projectId` por org en wins/weekly-actions, `OrgId` en `kanban-links.ts` y fechas con zod. Evita regresiones de todo lo anterior.

## 6. Supuestos y límites

- Mapeo acordado: Owner = `owner` de la org (+ `IsAppAdmin`), Admin = admin de proyecto, User = miembro con ACL individual. En Habitu `isOrgAdmin` = owner|admin de **organización** (el satélite no recibe rol de proyecto).
- Se asume que el diario y los hábitos son datos personales (así lo define `audit/context-map.md`: "diario personal"); si se decidiera que son compartidos por organización, H-01 baja a ALTO por el export/lectura a `viewer`/`customer`.
- Los UUID de otras organizaciones no son enumerables; por eso H-04, H-05 y H-06 son MEDIO y no ALTO.
- La revocación de permisos tarda hasta 15 min en llegar vía token (TTL del app-token); no es defecto de este repo y no se ha puntuado.
- No leído: cliente Angular (la seguridad aquí se evalúa solo en servidor), `prisma/migrations`, `xp-rules.ts`. El host se ha leído solo en `internal.routes.ts`, `access-rules.service.ts` y `app-token.service.ts`; su `resolve` ya falla cerrado para no miembros (hotfix en curso en su árbol de trabajo).
- Repos afectados por las acciones: H-03 y H-08 y H-06 (campo `actorId`) cambian contrato → host (`spec:build`/`spec:check`), `gradualhq-kanban` y `gradualhq-document` (re-fijar copia en `server/src/platform/`). El resto, solo `gradualhq-habitu`.

## 7. Estado de correcciones

Fecha: 2026-11-02. Sin cambios en `server/src/platform/contracts` ni `openapi`. Server: `tsc --noEmit` limpio y 78/78 tests en verde (nuevos en `server/src/authorization.integration.test.ts`; `prisma generate` dio EPERM por un proceso abierto al renombrar el motor, el cliente JS/tipos sí se regeneró y se verificó con `tsc --noEmit`).

| ID | Estado | Detalle |
|---|---|---|
| H-01 | Corregido | `UserId` en `JournalEntry`, `Habit` y `Win` (migración `20261102000000_personal_ownership`); diario, hábitos y check-ins se acotan por `{OrgId, UserId}` (404 a otros, también a administradores). Export: solo lo propio + áreas/objetivos visibles por ACL; los administradores reciben además las filas sin dueño. Criterio para filas antiguas: se asignan al creador del área (`Area.CreatedById`); sin área o sin creador quedan con `user_id NULL` (no se pierden: solo el export de administradores las entrega). Logros con tarjeta (automáticos de Kanban) y los de rango quedan sin dueño y visibles en la organización. |
| H-02 | Corregido | `shared/resource-access.ts`: `project:`, `area:`, `goal:` en áreas, objetivos, KR, proyectos del área, XP, historial de rango, snapshots, diario, hábitos, wins, acciones semanales, `/search`, `/metrics/summary` y export. Admin/owner con bypass; sin respuesta del host, 503 (falla cerrado). |
| H-03 | Corregido (parcial) | Editar/borrar áreas, objetivos y KR, vincular proyectos y crear objetivos en un área exige ser administrador, creador del área o tener una regla explícita `edit` del host (403 `OWNERSHIP_REQUIRED`); mover un proyecto exige gestionar también el área de origen. Pendiente: recortar la matriz por defecto de `user` (contrato) y el Admin de proyecto / acciones granulares. |
| H-04 | Corregido | `PUT /wins/:id` valida `areaId` por organización y visibilidad. |
| H-05 | Corregido | `POST /wins` valida `goalId`; `archivedCounts` acota por `OrgId`. |
| H-06 | Corregido | Estado de tarjetas filtrado por `project:<id>` de la tarjeta para no administradores (nombre de proyecto y progreso de subtareas). Pendiente (contrato): `actorId` en `card-state`. |
| H-07 | Corregido | Fechas válidas (400 en vez de 500), topes de longitud y de subtareas, `projectId` de acciones semanales validado por organización. |
| H-08 | Pendiente | `caps` ausente → rol `developer`: vive en `platform/contracts`; requiere cambio desde el host y re-fijar los tres satélites. |
| H-09 | Corregido | Tests de cross-user, cross-tenant, ACL `none`, falla cerrado, propiedad y migración. Falta la matriz completa rol × endpoint y el recorrido anti-regresión de rutas. |
| H-10 a H-14 | Pendiente | Severidad BAJA, fuera de alcance (leaderboard, `orgId` de eventos, `trustProxy`, mensaje del 503, ActivityLog). |

Efectos de comportamiento a tener en cuenta: un miembro ya no puede crear objetivos ni vincular proyectos en áreas ajenas sin regla `edit`; tests existentes ajustados para conceder acceso al proyecto (el fake del host devuelve `none` por defecto). `POST /weekly-actions/archive` sigue siendo de toda la organización (no auditado como hallazgo).

### 7.1 Fase 2 (contrato 1.1.0 del host) — sustituye al estado de H-03, H-06, H-08, H-09 y H-11 a H-14 de la tabla anterior

Copia re-fijada: `platform/contracts/access.ts` y `openapi/platform.json` idénticos a los del host (`details` opcional). Server: `tsc --noEmit` limpio y 88/88 tests. Los tests de H-01…H-07 (14) y 9 de los 10 de fase 2 fallan sin la corrección (se revirtió el código con `git stash`, sin tocar tests, y se restauró); el de la matriz rol × endpoint es una guarda de regresión y pasa antes y después.

| ID | Estado | Detalle |
|---|---|---|
| H-03 | Corregido | `access.resolveProjects` expone nivel, rol y acciones. Objetivos, KR, wins y acciones semanales vinculados a un proyecto exigen además de la capacidad la acción del proyecto: crear → `create`, modificar → `edit`, borrar → `delete`, completar acción semanal → `execute`; el admin del proyecto las tiene todas y puede gestionar los objetivos de su proyecto y las áreas que lo contienen (`PROJECT_ACTION_REQUIRED` 403 / `OWNERSHIP_REQUIRED`). Sin `details` (host anterior) se aplica el nivel: `edit` para cualquier escritura; fallo cerrado ante error (503). Matriz por defecto de `user`: NO se recorta. `area.manage`/`goal.manage` son lo que permite a cada usuario crear y gestionar sus propias áreas (modelo personal de Habitu); lo ajeno lo limita la autoría/ACL del servidor, no la matriz, y la matriz la emite el host (cambiarla solo en la copia local no tendría efecto). |
| H-06 | Parcial | El filtro por `project:` de la tarjeta cierra la fuga. `actorId` en `card-state` no se puede añadir sin cambiar el contrato y a Kanban: pendiente (host + kanban). |
| H-08 | Corregido | `capabilitiesOf` (fuera de `contracts`) devuelve conjunto vacío si el token no lleva `caps` (403). El helper de tests firma siempre `caps`. |
| H-09 | Corregido | Matriz rol (admin, developer, user, viewer, customer) × endpoints de lectura y escritura + cross-user, cross-tenant, ACL, details y eventos. No incluye un recorrido automático de rutas; la política central ya hace fallar el arranque si una ruta de escritura no tiene regla. |
| H-11 | Corregido | `project.upserted` con `payload.orgId` distinto al del sobre se ignora; `project.purged` borra acotado por organización; `projectsByIds` filtra por organización. |
| H-12 | Corregido | `trustProxy` configurable (`TRUST_PROXY`, por defecto `loopback`). |
| H-13 | Corregido | El 503 devuelve un mensaje fijo; el detalle va al log. |
| H-14 | Corregido | Actualizar/borrar áreas y objetivos registra `AREA`/`GOAL` en el ActivityLog del host. |
| H-10 | Pendiente | Decisión de producto (ranking visible a viewer/customer). |

Eventos (`platform/inbound.ts`, alineado con Kanban): `IdempotencyStore.release` y `try/catch` que libera el id si el manejador falla (el host reintenta, también `project.purged`), y `bodyLimit` del receptor.
Papelera: Habitu solo expone `GET /trash` con lista vacía (sin restaurar ni purgar), por lo que no necesita política por capacidad.
