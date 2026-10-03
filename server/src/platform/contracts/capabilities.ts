import { z } from 'zod';
import { idSchema } from './common';

/**
 * Roles por aplicación y capacidades: el host los administra y los firma en el app-token (`caps`);
 * cada satélite los aplica. Las capacidades restringen acciones, no sustituyen a los permisos por recurso.
 */
export const APP_ROLE_KEYS = ['admin', 'developer', 'user', 'viewer', 'customer'] as const;
export const appRoleKeySchema = z.enum(APP_ROLE_KEYS);
export type AppRoleKey = z.infer<typeof appRoleKeySchema>;

/** Rol de quien no tiene uno asignado ni gobierna la organización. */
export const DEFAULT_APP_ROLE: AppRoleKey = 'developer';

export const APP_ROLE_NAMES: Record<AppRoleKey, string> = {
  admin: 'Administradores',
  developer: 'Desarrolladores',
  user: 'Usuarios',
  viewer: 'Interesados',
  customer: 'Clientes',
};

/** Roles de organización con acceso total (dueño y administradores). */
export const isOrgAdminRole = (role: string | undefined | null): boolean => role === 'owner' || role === 'admin';

export interface CapabilityDef {
  readonly key: string;
  readonly label: string;
  readonly group: string;
}

export const APP_CAPABILITIES: Readonly<Record<string, readonly CapabilityDef[]>> = {
  'gradualhq-kanban': [
    { key: 'board.view', label: 'Ver tableros y tarjetas', group: 'Tableros' },
    { key: 'board.configure', label: 'Configurar tableros, columnas, campos y automatizaciones', group: 'Tableros' },
    { key: 'card.create', label: 'Crear tarjetas', group: 'Tarjetas' },
    { key: 'card.edit', label: 'Editar tarjetas', group: 'Tarjetas' },
    { key: 'card.transition', label: 'Mover tarjetas entre columnas', group: 'Tarjetas' },
    { key: 'card.resolve', label: 'Resolver y reabrir tarjetas', group: 'Tarjetas' },
    { key: 'card.delete', label: 'Eliminar tarjetas', group: 'Tarjetas' },
    { key: 'comment.create', label: 'Comentar', group: 'Colaboración' },
    { key: 'attachment.upload', label: 'Subir adjuntos', group: 'Colaboración' },
  ],
  'gradualhq-document': [
    { key: 'page.view', label: 'Ver páginas', group: 'Páginas' },
    { key: 'page.create', label: 'Crear páginas', group: 'Páginas' },
    { key: 'page.edit', label: 'Editar páginas', group: 'Páginas' },
    { key: 'page.delete', label: 'Eliminar páginas', group: 'Páginas' },
    { key: 'version.restore', label: 'Restaurar versiones', group: 'Páginas' },
    { key: 'space.configure', label: 'Configurar espacios y plantillas', group: 'Espacios' },
  ],
  'gradualhq-habitu': [
    { key: 'growth.view', label: 'Ver áreas, objetivos y progreso', group: 'Crecimiento' },
    { key: 'area.manage', label: 'Gestionar áreas de vida y sus proyectos', group: 'Crecimiento' },
    { key: 'goal.manage', label: 'Gestionar objetivos y resultados clave', group: 'Crecimiento' },
    { key: 'habit.manage', label: 'Gestionar hábitos y registros', group: 'Crecimiento' },
    { key: 'journal.write', label: 'Escribir en el diario y la semana', group: 'Diario' },
    { key: 'win.create', label: 'Registrar logros', group: 'Diario' },
    { key: 'xp.configure', label: 'Configurar rangos y reglas de XP', group: 'Configuración' },
  ],
};

export const GENERIC_CAPABILITIES: readonly CapabilityDef[] = [{ key: 'app.open', label: 'Abrir la aplicación', group: 'General' }];

type NonAdminRole = Exclude<AppRoleKey, 'admin'>;

const DEFAULT_MATRIX: Readonly<Record<string, Record<NonAdminRole, readonly string[]>>> = {
  'gradualhq-kanban': {
    developer: ['board.view', 'card.create', 'card.edit', 'card.transition', 'card.resolve', 'comment.create', 'attachment.upload'],
    user: ['board.view', 'card.create', 'comment.create', 'attachment.upload'],
    viewer: ['board.view'],
    customer: ['board.view', 'card.create', 'comment.create', 'attachment.upload'],
  },
  'gradualhq-document': {
    developer: ['page.view', 'page.create', 'page.edit', 'page.delete', 'version.restore'],
    user: ['page.view', 'page.create', 'page.edit'],
    viewer: ['page.view'],
    customer: ['page.view'],
  },
  'gradualhq-habitu': {
    developer: ['growth.view', 'area.manage', 'goal.manage', 'habit.manage', 'journal.write', 'win.create'],
    user: ['growth.view', 'area.manage', 'goal.manage', 'habit.manage', 'journal.write', 'win.create'],
    viewer: ['growth.view'],
    customer: ['growth.view'],
  },
};

export function capabilityCatalogOf(appKey: string): readonly CapabilityDef[] {
  return APP_CAPABILITIES[appKey] ?? GENERIC_CAPABILITIES;
}

/** Capacidades con las que nace cada rol. `admin` las tiene todas. */
export function defaultCapabilities(appKey: string, role: AppRoleKey): string[] {
  const catalog = capabilityCatalogOf(appKey).map((c) => c.key);
  if (role === 'admin') return catalog;
  return [...(DEFAULT_MATRIX[appKey]?.[role] ?? catalog)];
}

/** Rol que se aplica sin asignación explícita. */
export function implicitAppRole(orgRole: string | undefined | null): AppRoleKey {
  return isOrgAdminRole(orgRole) ? 'admin' : DEFAULT_APP_ROLE;
}

/**
 * Capacidades efectivas de un token o sesión. Si el host aún no envía `caps` (versión anterior),
 * se usan las del rol implícito para no cambiar el comportamiento.
 */
export function effectiveCapabilities(appKey: string, orgRole: string | undefined | null, caps?: readonly string[] | null): ReadonlySet<string> {
  return new Set(caps ?? defaultCapabilities(appKey, implicitAppRole(orgRole)));
}

/** Tipo de recurso (`card:<id>`) → app que lo gestiona y capacidades que equivalen a verlo y editarlo. */
export const RESOURCE_CAPABILITIES: Readonly<Record<string, { app: string; view: string; edit: string }>> = {
  board: { app: 'gradualhq-kanban', view: 'board.view', edit: 'board.configure' },
  card: { app: 'gradualhq-kanban', view: 'board.view', edit: 'card.edit' },
  docspace: { app: 'gradualhq-document', view: 'page.view', edit: 'space.configure' },
  docpage: { app: 'gradualhq-document', view: 'page.view', edit: 'page.edit' },
  area: { app: 'gradualhq-habitu', view: 'growth.view', edit: 'area.manage' },
  goal: { app: 'gradualhq-habitu', view: 'growth.view', edit: 'goal.manage' },
};

export const capabilityDefSchema = z.object({ key: z.string().min(1), label: z.string().min(1), group: z.string().min(1) });

export const appRoleDtoSchema = z.object({
  id: idSchema,
  appId: idSchema,
  key: appRoleKeySchema,
  name: z.string().min(1),
  capabilities: z.array(z.string()),
  isDefault: z.boolean(),
  locked: z.boolean(),
});

export const appRolesAdminEntrySchema = z.object({
  app: z.object({ id: idSchema, key: z.string().min(1), name: z.string().min(1), icon: z.string().nullable().optional() }),
  capabilities: z.array(capabilityDefSchema),
  roles: z.array(appRoleDtoSchema),
});

export const updateAppRoleInputSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    capabilities: z.array(z.string().min(1)).max(100).optional(),
    isDefault: z.literal(true).optional(),
  })
  .refine((v) => v.name !== undefined || v.capabilities !== undefined || v.isDefault !== undefined, 'Nada que actualizar');

export const memberAppRoleInputSchema = z.object({ roleKey: appRoleKeySchema.nullable() });

export const memberAppRoleDtoSchema = z.object({
  userId: idSchema,
  appId: idSchema,
  roleKey: appRoleKeySchema,
  explicit: z.boolean(),
});

export type AppRoleDto = z.infer<typeof appRoleDtoSchema>;
export type AppRolesAdminEntry = z.infer<typeof appRolesAdminEntrySchema>;
export type UpdateAppRoleInput = z.infer<typeof updateAppRoleInputSchema>;
export type MemberAppRoleInput = z.infer<typeof memberAppRoleInputSchema>;
export type MemberAppRoleDto = z.infer<typeof memberAppRoleDtoSchema>;
