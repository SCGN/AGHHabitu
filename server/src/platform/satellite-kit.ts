import type { JWTVerifyGetKey } from 'jose';
import { handoffRedeemResponseSchema } from './contracts/auth';
import { isOrgAdminRole } from './contracts/capabilities';
import {
  projectCreateResponseSchema,
  projectListResponseSchema,
  projectLookupResponseSchema,
  teamLookupResponseSchema,
  userLookupResponseSchema,
  type ActivityInput,
  type NotificationInput,
  type ProjectCreateRequest,
} from './contracts/federation';
import { createAccessClient } from './access-client';
import { createAuthenticate, createRequireOrg, type AppUserProjection } from './auth';
import { createEventPublisher, createHostClient, HostCallError, type EventPublisherOptions } from './host-client';

export interface SatelliteKitOptions {
  /** Clave de la app en el catálogo (aud de los tokens que acepta). */
  appKey: string;
  /** Claves públicas del host (JWKS): verifican tokens sin consultar ninguna base de datos. */
  keys: JWTVerifyGetKey;
  /** Secreto propio de la app con el que firma todo lo que envía al host. */
  appSecret: string;
  keyVersion: number;
  /** Raíz del host (no /api/v1): las rutas internas cuelgan de /internal. */
  hostBaseUrl: string;
  projection?: AppUserProjection;
  fetchImpl?: typeof fetch;
  accessCacheTtlMs?: number;
  events?: EventPublisherOptions;
  onError?: (message: string, error: unknown) => void;
}

/**
 * Lo que toda app necesita de la plataforma, hablando solo HTTP con el host: autenticación por token acotado,
 * contexto de organización desde los claims, permisos, datos del host, actividad, notificaciones, bus de eventos y
 * llamadas a otras apps (relay). Actividad, notificaciones y eventos nunca lanzan: no deben tumbar la operación.
 */
export function createSatelliteKit(options: SatelliteKitOptions) {
  const host = createHostClient({
    hostBaseUrl: options.hostBaseUrl,
    appKey: options.appKey,
    appSecret: options.appSecret,
    keyVersion: options.keyVersion,
    fetchImpl: options.fetchImpl,
  });
  const report = options.onError ?? ((message: string, error: unknown) => console.error(`[${options.appKey}] ${message}`, error));

  return {
    authenticate: createAuthenticate({ appKey: options.appKey, keys: options.keys, projection: options.projection }),
    requireOrg: createRequireOrg(),
    access: createAccessClient({ host, cacheTtlMs: options.accessCacheTtlMs, onError: report }),
    events: createEventPublisher(host, { onError: report, ...options.events }),
    settings: {
      /** Ajustes de esta app para la organización, definidos por su administrador en GradualHQ ({} si no hay ninguno). */
      async get(orgId: string): Promise<Record<string, unknown>> {
        const raw = (await host.post('/internal/apps/settings', { orgId })) as { settings?: Record<string, unknown> };
        return raw.settings ?? {};
      },
    },
    databasePool: {
      /** Ajustes de conexión a la base de datos que el Owner fijó en GradualHQ para esta app (`{}` si no hay ninguno o el host es anterior). */
      async get(): Promise<unknown> {
        try {
          return ((await host.post('/internal/platform/database-pool', {})) as { settings?: unknown }).settings ?? {};
        } catch (error) {
          if (error instanceof HostCallError && error.status === 404) return {};
          throw error;
        }
      },
    },
    /** Canjea el código de traspaso de sesión que el host entregó al navegador (ruta firmada, un solo uso). */
    handoff: {
      async redeem(code: string) {
        return handoffRedeemResponseSchema.parse(await host.post('/internal/auth/handoff/redeem', { code }));
      },
    },
    /** Llamada a otra app a través del host (lista permitida y activación de ambas en la organización). */
    relay: <T>(targetApp: string, path: string, payload: { orgId: string }) => host.relay<T>(targetApp, path, payload),
    projects: {
      /** Datos de un proyecto del host (null si no existe). Se usa cuando el evento project.upserted aún no ha llegado. */
      async lookup(projectId: string) {
        const raw = await host.post('/internal/projects/lookup', { projectId });
        return projectLookupResponseSchema.parse(raw).project;
      },
      /** Todos los proyectos activos de una organización (sincronización inicial de la copia local). */
      async list(orgId: string) {
        const raw = await host.post('/internal/projects/list', { orgId });
        return projectListResponseSchema.parse(raw).projects;
      },
      /**
       * Crea el proyecto en el host (lo propaga a todas las apps con project.upserted); el host rechaza a quien no pueda
       * crear. Devuelve null si el host es anterior a esta ruta (404): el llamante crea entonces un proyecto propio.
       */
      async create(input: ProjectCreateRequest) {
        try {
          return projectCreateResponseSchema.parse(await host.post('/internal/projects/create', input)).project;
        } catch (error) {
          if (error instanceof HostCallError && error.status === 404) return null;
          throw error;
        }
      },
    },
    users: {
      /** Datos de miembros de la organización (asignaciones a usuarios que aún no han entrado en esta app). */
      async lookup(orgId: string, userIds: string[]) {
        if (userIds.length === 0) return [];
        const raw = await host.post('/internal/users/lookup', { orgId, userIds });
        return userLookupResponseSchema.parse(raw).users;
      },
    },
    teams: {
      /** Equipos de la organización (validar y nombrar los que se asignan a un elemento). */
      async lookup(orgId: string, teamIds: string[]) {
        if (teamIds.length === 0) return [];
        const raw = await host.post('/internal/teams/lookup', { orgId, teamIds });
        return teamLookupResponseSchema.parse(raw).teams;
      },
    },
    activity: {
      async log(input: ActivityInput): Promise<void> {
        try {
          await host.post('/internal/activities', input);
        } catch (error) {
          report('No se pudo registrar la actividad en el host', error);
        }
      },
    },
    notifications: {
      async send(input: NotificationInput): Promise<void> {
        try {
          await host.post('/internal/notifications', input);
        } catch (error) {
          report('No se pudo enviar la notificación al host', error);
        }
      },
    },
  };
}

export type SatelliteKit = ReturnType<typeof createSatelliteKit>;

/** Roles con acceso total dentro de una organización (el host aplica la misma regla en su AccessRulesService). */
export const isOrgAdmin = (role: string | undefined): boolean => isOrgAdminRole(role);
