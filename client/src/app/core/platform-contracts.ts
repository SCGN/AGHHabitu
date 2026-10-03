/**
 * Contrato con el host GradualHQ, definido localmente (sin paquete compartido). La referencia es la especificación
 * que publica el host en /api/v1/platform/spec; el servidor de esta app comprueba su copia en CI.
 */

/** Sesión que el host entrega a la app (remote federado) o que la app crea en modo autónomo. */
export interface GradualSession {
  readonly appKey: string;
  /** Base de la API de la app (ApiBaseUrl del catálogo). */
  readonly apiBaseUrl: string;
  readonly orgSlug: string;
  readonly role: string;
  /** Capacidades del usuario en esta app. Si faltan, `sessionCan` aplica las del rol por defecto. */
  readonly capabilities?: readonly string[];
  readonly user: { id: string; email: string; fullName?: string; avatarUrl?: string | null };
  /** Token acotado (aud = appKey, 15 min). El host lo renueva; nunca es el token maestro del host. */
  getToken(): Promise<string>;
  /** Token acotado para OTRA app instalada. Falla si no está disponible. */
  getTokenFor(appKey: string): Promise<string>;
  /** URL base de la API de otra app instalada, si existe y está disponible para la organización. */
  apiBaseUrlOf(appKey: string): string | null;
  /** Cierra la sesión en GradualHQ (en modo embebido, delega en el host). */
  logout(): Promise<void>;
}

/** Punto de entrada que la app expone como './Routes' para el host. */
export interface GradualRemoteEntry<TRoute = unknown> {
  createRoutes(session: GradualSession): TRoute[];
}

/** POST {host}/api/v1/auth/app-token */
export interface AppTokenResponse {
  token: string;
  expiresAt: string;
  orgSlug: string;
}

/** GET {host}/api/v1/apps/menu (solo lo que usa esta app). */
export interface MenuResponse {
  apps: { id: string; key: string; apiBaseUrl?: string | null }[];
  capabilities?: Record<string, string[]>;
}

const APP_KEY = 'gradualhq-habitu';
/** Capacidades del rol por defecto (developer) en esta app; dueños y administradores las tienen todas. */
const DEFAULT_CAPABILITIES = ['growth.view', 'area.manage', 'goal.manage', 'habit.manage', 'journal.write', 'win.create'];
const isOrgAdminRole = (role: string) => role === 'owner' || role === 'admin';

/** ¿Puede el usuario ejercer una capacidad? El servidor lo impone igualmente: aquí solo se decide qué se muestra. */
export function sessionCan(session: Pick<GradualSession, 'appKey' | 'role' | 'capabilities'>, capability: string): boolean {
  if (session.capabilities) return session.capabilities.includes(capability);
  if (session.appKey !== APP_KEY) return false;
  return isOrgAdminRole(session.role) || DEFAULT_CAPABILITIES.includes(capability);
}
