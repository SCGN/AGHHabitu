import type { AccessLevel, ProjectActionName } from '../platform/contracts';
import { ForbiddenError, NotFoundError } from '../platform';
import type { Actor } from './actor';
import { services } from './services';

/**
 * ACL por usuario del host (`project:`, `area:`, `goal:`). Propietarios y administradores de la organización lo ven
 * todo; el resto depende del nivel que resuelva el host. Sin respuesta del host el cliente de acceso lanza 503
 * (falla cerrado) y un recurso sin nivel se trata como `none`.
 */
export const areaRef = (id: string) => `area:${id}`;
export const goalRef = (id: string) => `goal:${id}`;
export const projectRef = (id: string) => `project:${id}`;

async function levelsOf(actor: Actor, resources: string[]): Promise<Record<string, AccessLevel | null>> {
  if (resources.length === 0) return {};
  return services().kit.access.resolveMany(actor.orgId, actor.userId, [...new Set(resources)]);
}

/** Filas visibles: todos los recursos que `resourcesOf` devuelve para la fila deben tener un nivel distinto de `none`. */
export async function filterVisible<T>(actor: Actor, rows: T[], resourcesOf: (row: T) => string[]): Promise<T[]> {
  if (actor.isAdmin || actor.local || rows.length === 0) return rows;
  const levels = await levelsOf(actor, rows.flatMap(resourcesOf));
  return rows.filter((row) => resourcesOf(row).every((r) => (levels[r] ?? 'none') !== 'none'));
}

/** 404 (igual que "no existe") si el usuario no puede ver alguno de los recursos. */
export async function assertVisible(actor: Actor, resources: string[], message: string): Promise<void> {
  if (actor.isAdmin || actor.local) return;
  const levels = await levelsOf(actor, resources);
  if (resources.some((r) => (levels[r] ?? 'none') === 'none')) throw new NotFoundError(message);
}

interface ProjectPermission {
  level: AccessLevel;
  isProjectAdmin: boolean;
  allows: (action: ProjectActionName) => boolean;
}

/**
 * Permiso del usuario en un proyecto. Con `details` del host (contrato 1.1.0): el admin del proyecto puede todo y el resto
 * lo que digan sus `actions`. Sin `details` (host anterior) se conserva el comportamiento por nivel: ver = `view`/`edit`,
 * cualquier otra acción = `edit`.
 */
async function projectPermissions(actor: Actor, projectIds: string[]): Promise<Map<string, ProjectPermission>> {
  const unique = [...new Set(projectIds)];
  if (actor.isAdmin) return new Map(unique.map((id) => [id, { level: 'edit', isProjectAdmin: true, allows: () => true }]));
  if (actor.local) {
    const level: AccessLevel = actor.role === 'viewer' ? 'view' : 'edit';
    return new Map(unique.map((id) => [id, { level, isProjectAdmin: false, allows: (action: ProjectActionName) => (action === 'view' ? true : level === 'edit') }]));
  }
  const resolved = await services().kit.access.resolveProjects(actor.orgId, actor.userId, unique);
  return new Map(
    unique.map((id) => {
      const { level, detail } = resolved[id] ?? { level: 'none' as const };
      const permission: ProjectPermission = detail
        ? {
            level,
            isProjectAdmin: detail.role === 'admin',
            allows: (action) => level !== 'none' && (detail.role === 'admin' || detail.actions.includes(action)),
          }
        : { level, isProjectAdmin: false, allows: (action) => (action === 'view' ? level !== 'none' : level === 'edit') };
      return [id, permission];
    }),
  );
}

/** Acción concreta sobre un proyecto: 404 si no lo ve, 403 si lo ve pero no puede ejecutar la acción. */
export async function assertProjectAction(actor: Actor, projectId: string, action: ProjectActionName): Promise<void> {
  const permission = (await projectPermissions(actor, [projectId])).get(projectId)!;
  if (permission.level === 'none') throw new NotFoundError('Proyecto no encontrado');
  if (!permission.allows(action)) throw new ForbiddenError(`No tienes permiso de «${action}» sobre el proyecto`, 'PROJECT_ACTION_REQUIRED');
}

async function isAdminOfAnyProject(actor: Actor, projectIds: string[]): Promise<boolean> {
  if (actor.isAdmin || projectIds.length === 0) return actor.isAdmin;
  return [...(await projectPermissions(actor, projectIds)).values()].some((p) => p.isProjectAdmin);
}

/**
 * Gestionar un área ajena: administradores de la organización, su creador, el admin de alguno de sus proyectos o quien tenga
 * una regla explícita `edit` concedida por el administrador. El nivel por defecto de un miembro NO basta: sin esto cualquier
 * miembro podría modificar lo de los demás con la capacidad `area.manage` que reciben por defecto.
 */
export async function assertAreaManage(actor: Actor, area: { Id: string; CreatedById: string | null }, linkedProjectIds: string[] = []): Promise<void> {
  if (actor.isAdmin || area.CreatedById === actor.userId) return;
  const explicit = await services().kit.access.direct(actor.orgId, actor.userId, areaRef(area.Id));
  if (explicit === 'edit' || (await isAdminOfAnyProject(actor, linkedProjectIds))) return;
  throw new ForbiddenError('Solo el creador del área o un administrador pueden modificarla', 'OWNERSHIP_REQUIRED');
}

/**
 * Gestionar un objetivo: (gestionar su área, regla explícita `edit` sobre el objetivo o ser admin de su proyecto) Y, si está
 * vinculado a un proyecto, tener la acción pedida sobre él (el admin del proyecto las tiene todas).
 */
export async function assertGoalManage(
  actor: Actor,
  goal: { Id: string; ProjectId: string | null },
  area: { Id: string; CreatedById: string | null },
  action: ProjectActionName,
): Promise<void> {
  if (!actor.isAdmin) {
    const access = services().kit.access;
    const projectAdmin = goal.ProjectId ? await isAdminOfAnyProject(actor, [goal.ProjectId]) : false;
    const owns = area.CreatedById === actor.userId;
    if (!projectAdmin && !owns) {
      const [onGoal, onArea] = await Promise.all([access.direct(actor.orgId, actor.userId, goalRef(goal.Id)), access.direct(actor.orgId, actor.userId, areaRef(area.Id))]);
      if (onGoal !== 'edit' && onArea !== 'edit') throw new ForbiddenError('Solo el creador del área o un administrador pueden modificar sus objetivos', 'OWNERSHIP_REQUIRED');
    }
  }
  if (goal.ProjectId) await assertProjectAction(actor, goal.ProjectId, action);
}
