import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ForbiddenError, UnauthorizedError } from './errors';

/** Capacidades del usuario autenticado en esta app, según su app-token. */
export function capabilitiesOf(request: FastifyRequest): ReadonlySet<string> {
  if (!request.auth) throw new UnauthorizedError('Se requiere autenticación previa para comprobar capacidades');
  // Falla cerrado: un token sin `caps` (host anterior o claim omitido) no concede ninguna capacidad en vez de la matriz por defecto.
  return new Set(request.auth.caps ?? []);
}

export function can(request: FastifyRequest, capability: string): boolean {
  return capabilitiesOf(request).has(capability);
}

export function assertCan(request: FastifyRequest, capability: string, message = 'Tu rol no permite esta acción'): void {
  if (!can(request, capability)) throw new ForbiddenError(message, 'CAPABILITY_REQUIRED');
}

/** preHandler: exige una capacidad del rol (va después de `authenticate`). */
export function requireCapability(capability: string, message?: string) {
  return async function requireCapabilityHandler(request: FastifyRequest): Promise<void> {
    assertCan(request, capability, message);
  };
}

/** Capacidad(es) que exige una ruta; `null` = la ruta no depende del rol (p. ej. la papelera, gobernada por niveles). */
export type CapabilityResolver = string | null | ((request: FastifyRequest) => string | readonly string[] | null);

export interface CapabilityPolicyOptions {
  /** Solo se controlan las rutas bajo este prefijo (las de organización). */
  prefix: string;
  /** Capacidad de lectura exigida a todo GET/HEAD bajo el prefijo. */
  read: string;
  /** `'<MÉTODO> <ruta relativa al prefijo>'` → capacidad. Toda ruta de escritura debe figurar (se valida al arrancar). */
  rules: Readonly<Record<string, CapabilityResolver>>;
}

const READ_METHODS = new Set(['GET', 'HEAD']);

/**
 * Política central de capacidades de un satélite. Se registra ANTES que las rutas: añade un preHandler de ruta,
 * que se ejecuta después de los hooks `authenticate`/`requireOrg` de cada plugin. Una ruta de escritura sin
 * regla hace fallar el arranque, para que ninguna quede sin controlar por olvido.
 */
export function registerCapabilityPolicy(app: FastifyInstance, options: CapabilityPolicyOptions): void {
  app.addHook('onRoute', (route) => {
    if (!route.url.startsWith(options.prefix)) return;
    const methods = [route.method].flat().map((m) => m.toUpperCase());
    if (methods.includes('OPTIONS')) return;

    const path = route.url.slice(options.prefix.length) || '/';
    const method = methods.find((m) => m !== 'HEAD') ?? 'HEAD';
    const resolver = READ_METHODS.has(method) ? options.read : options.rules[`${method} ${path}`];
    if (resolver === undefined) throw new Error(`Ruta sin capacidad asignada en la política: ${method} ${path}`);
    if (resolver === null) return;

    const check = async (request: FastifyRequest) => {
      const needed = typeof resolver === 'function' ? resolver(request) : resolver;
      for (const capability of [needed ?? []].flat()) assertCan(request, capability);
    };
    route.preHandler = [...[route.preHandler ?? []].flat(), check] as typeof route.preHandler;
  });
}
