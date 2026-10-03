import type { AppTokenClaims } from './contracts/auth';

declare module 'fastify' {
  interface FastifyRequest {
    user?: { id: string; email: string };
    auth?: AppTokenClaims;
    organization?: { Id: string; Slug: string };
    membership?: { OrgId: string; UserId: string; Role: string };
  }
}

export {};
