import { accessQueryResponseSchema, type AccessLevel, type ProjectAccessDetail } from './contracts/access';
import { ServiceUnavailableError } from './errors';
import type { HostClient } from './host-client';

export interface AccessClientOptions {
  host: HostClient;
  cacheTtlMs?: number;
  now?: () => number;
  /** Detalle técnico de un fallo de consulta: va al log, nunca a la respuesta. */
  onError?: (message: string, error: unknown) => void;
}

type Mode = 'resolve' | 'direct';
interface Entry {
  value: AccessLevel | null;
  /** Rol y acciones del proyecto (solo `project:<id>` en modo resolve y si el host los envía). */
  detail?: ProjectAccessDetail;
}

/**
 * Los permisos (AccessRule, equipos, membresía de proyecto) viven en el host. Las apps satélite los
 * consultan por un canal interno firmado, con una caché corta. Si el host no responde se falla
 * cerrado (503): nunca se concede acceso por defecto ante un error.
 */
export function createAccessClient(options: AccessClientOptions) {
  const client = options.host;
  const ttl = options.cacheTtlMs ?? 30_000;
  const now = options.now ?? Date.now;
  const report = options.onError ?? ((message: string, error: unknown) => console.error(`[access] ${message}`, error));
  const cache = new Map<string, Entry & { expires: number }>();
  const keyOf = (mode: Mode, orgId: string, userId: string, resource: string) => `${mode}|${orgId}|${userId}|${resource}`;

  /** Consulta por lotes: solo se envían al host los recursos que no están en caché (una única petición). */
  async function fetchMany(orgId: string, userId: string, resources: string[], mode: Mode): Promise<Record<string, Entry>> {
    const result: Record<string, Entry> = {};
    const missing: string[] = [];

    for (const resource of new Set(resources)) {
      const hit = cache.get(keyOf(mode, orgId, userId, resource));
      if (hit && hit.expires > now()) result[resource] = hit;
      else missing.push(resource);
    }

    for (let start = 0; start < missing.length; start += 100) {
      const chunk = missing.slice(start, start + 100);
      let response: ReturnType<typeof accessQueryResponseSchema.parse>;
      try {
        const raw = await client.post('/internal/access/query', { orgId, userId, items: chunk.map((resource) => ({ resource, mode })) });
        response = accessQueryResponseSchema.parse(raw);
      } catch (error) {
        report('No se pudo consultar los permisos al host', error);
        throw new ServiceUnavailableError('No se pudo consultar los permisos al host', 'ACCESS_HOST_UNAVAILABLE');
      }
      for (const resource of chunk) {
        const entry: Entry = { value: response.results[resource] ?? null, detail: response.details?.[resource] };
        result[resource] = entry;
        cache.set(keyOf(mode, orgId, userId, resource), { ...entry, expires: now() + ttl });
      }
    }
    return result;
  }

  async function queryMany(orgId: string, userId: string, resources: string[], mode: Mode): Promise<Record<string, AccessLevel | null>> {
    const entries = await fetchMany(orgId, userId, resources, mode);
    return Object.fromEntries(Object.entries(entries).map(([resource, entry]) => [resource, entry.value]));
  }

  return {
    resolve: async (orgId: string, userId: string, resource: string): Promise<AccessLevel> =>
      (await queryMany(orgId, userId, [resource], 'resolve'))[resource] ?? 'none',
    direct: async (orgId: string, userId: string, resource: string): Promise<AccessLevel | null> =>
      (await queryMany(orgId, userId, [resource], 'direct'))[resource] ?? null,
    resolveMany: (orgId: string, userId: string, resources: string[]) => queryMany(orgId, userId, resources, 'resolve'),
    directMany: (orgId: string, userId: string, resources: string[]) => queryMany(orgId, userId, resources, 'direct'),
    /** Nivel y, si el host lo envía, rol y acciones del usuario en cada proyecto (`details` del contrato 1.1.0). */
    resolveProjects: async (orgId: string, userId: string, projectIds: string[]): Promise<Record<string, { level: AccessLevel; detail?: ProjectAccessDetail }>> => {
      const entries = await fetchMany(orgId, userId, projectIds.map((id) => `project:${id}`), 'resolve');
      return Object.fromEntries(projectIds.map((id) => [id, { level: entries[`project:${id}`]?.value ?? 'none', detail: entries[`project:${id}`]?.detail }]));
    },
    clear: () => cache.clear(),
  };
}

export type AccessClient = ReturnType<typeof createAccessClient>;
