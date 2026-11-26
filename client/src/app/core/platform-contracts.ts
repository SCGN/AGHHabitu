/** Sesión de la app: la crea IamSession (identidad propia, ADR 0002). */
export interface HabituSession {
  readonly appKey: string;
  /** Base de la API de la app. */
  readonly apiBaseUrl: string;
  readonly orgSlug: string;
  readonly role: string;
  /** Capacidades del usuario en esta app. Si faltan, `sessionCan` aplica las del rol por defecto. */
  readonly capabilities?: readonly string[];
  readonly user: { id: string; email: string; fullName?: string; avatarUrl?: string | null };
  /** Token de acceso (15 min); se renueva solo con la cookie de refresh. */
  getToken(): Promise<string>;
  /** Cierra la sesión. */
  logout(): Promise<void>;
}

const APP_KEY = 'gradualhq-habitu';
/** Capacidades del rol por defecto (developer) en esta app; dueños y administradores las tienen todas. */
const DEFAULT_CAPABILITIES = ['growth.view', 'area.manage', 'goal.manage', 'habit.manage', 'journal.write', 'win.create'];
export const isOrgAdminRole = (role: string) => role === 'owner' || role === 'admin';

/** ¿Puede el usuario ejercer una capacidad? El servidor lo impone igualmente: aquí solo se decide qué se muestra. */
export function sessionCan(session: Pick<HabituSession, 'appKey' | 'role' | 'capabilities'>, capability: string): boolean {
  if (session.capabilities) return session.capabilities.includes(capability);
  if (session.appKey !== APP_KEY) return false;
  return isOrgAdminRole(session.role) || DEFAULT_CAPABILITIES.includes(capability);
}
