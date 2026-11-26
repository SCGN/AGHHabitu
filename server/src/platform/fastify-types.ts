import type { AppTokenClaims } from './contracts/auth';

declare module 'fastify' {
  interface FastifyInstance {
    /** Rutas registradas (método y URL completa): permite comprobar que todas están documentadas. */
    registeredRoutes: { method: string; url: string }[];
  }
  interface FastifyRequest {
    user?: { id: string; email: string };
    auth?: AppTokenClaims;
    /** El token lo emitió la identidad propia de esta aplicación (no el host): el acceso lo decide el rol de la cuenta. */
    local?: boolean;
    organization?: { Id: string; Slug: string };
    membership?: { OrgId: string; UserId: string; Role: string };
  }
}

export {};
