import { accessQueryResponseSchema, type AccessLevel } from './contracts/access';
import { ServiceUnavailableError } from './errors';
import type { HostClient } from './host-client';

export interface AccessClientOptions {
  host: HostClient;
  cacheTtlMs?: number;
  now?: () => number;
}

type Mode = 'resolve' | 'direct';

/**
 * Los permisos (AccessRule, equipos, membresía de proyecto) viven en el host. Las apps satélite los
 * consultan por un canal interno firmado, con una caché corta. Si el host no responde se falla
 * cerrado (503): nunca se concede acceso por defecto ante un error.
 */
export function createAccessClient(options: AccessClientOptions) {
  const client = options.host;
  const ttl = options.cacheTtlMs ?? 30_000;
  const now = options.now ?? Date.now;
  const cache = new Map<string, { value: AccessLevel | null; expires: number }>();
  const keyOf = (mode: Mode, orgId: string, userId: string, resource: string) => `${mode}|${orgId}|${userId}|${resource}`;

  /** Consulta por lotes: solo se envían al host los recursos que no están en caché (una única petición). */
  async function queryMany(orgId: string, userId: string, resources: string[], mode: Mode): Promise<Record<string, AccessLevel | null>> {
    const result: Record<string, AccessLevel | null> = {};
    const missing: string[] = [];

    for (const resource of new Set(resources)) {
      const hit = cache.get(keyOf(mode, orgId, userId, resource));
      if (hit && hit.expires > now()) result[resource] = hit.value;
      else missing.push(resource);
    }

    for (let start = 0; start < missing.length; start += 100) {
      const chunk = missing.slice(start, start + 100);
      let results: Record<string, AccessLevel | null>;
      try {
        const raw = await client.post('/internal/access/query', { orgId, userId, items: chunk.map((resource) => ({ resource, mode })) });
        results = accessQueryResponseSchema.parse(raw).results;
      } catch (error) {
        throw new ServiceUnavailableError(
          `No se pudo consultar los permisos al host: ${error instanceof Error ? error.message : String(error)}`,
          'ACCESS_HOST_UNAVAILABLE',
        );
      }
      for (const resource of chunk) {
        const value = results[resource] ?? null;
        result[resource] = value;
        cache.set(keyOf(mode, orgId, userId, resource), { value, expires: now() + ttl });
      }
    }
    return result;
  }

  return {
    resolve: async (orgId: string, userId: string, resource: string): Promise<AccessLevel> =>
      (await queryMany(orgId, userId, [resource], 'resolve'))[resource] ?? 'none',
    direct: async (orgId: string, userId: string, resource: string): Promise<AccessLevel | null> =>
      (await queryMany(orgId, userId, [resource], 'direct'))[resource] ?? null,
    resolveMany: (orgId: string, userId: string, resources: string[]) => queryMany(orgId, userId, resources, 'resolve'),
    directMany: (orgId: string, userId: string, resources: string[]) => queryMany(orgId, userId, resources, 'direct'),
    clear: () => cache.clear(),
  };
}

export type AccessClient = ReturnType<typeof createAccessClient>;
