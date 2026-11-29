import type { FastifyInstance, FastifyRequest } from 'fastify';
import { jwtVerify } from 'jose';
import { ForbiddenError, UnauthorizedError } from '../../platform/errors';
import { createDiscoveryClient, failoverSettings } from '../../shared/failover';
import { createFailoverStatusService, type ConnectedNode } from '../../shared/failover/failover-status';
import { prisma } from '../../shared/prisma';
import type { AccessTokenSigner } from '../iam/tokens';

export interface FailoverStatusRoutesOptions {
  signer: AccessTokenSigner;
  audience: string;
}

async function connectedNode(): Promise<ConnectedNode> {
  const [row] = await prisma.$queryRaw<{ host: string | null; port: number | null; database: string; read_only: string }[]>`
    SELECT host(inet_server_addr()) AS host, inet_server_port() AS port, current_database() AS database, current_setting('transaction_read_only') AS read_only`;
  return { host: row?.host ?? null, port: row?.port ?? null, database: row?.database ?? null, readOnly: row ? row.read_only === 'on' : null };
}

/** Solo el Owner de la app (identidad propia): el token de sesión de la app y `IamUser.IsOwner`. */
async function requireOwner(request: FastifyRequest, options: FailoverStatusRoutesOptions): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw new UnauthorizedError('Se requiere un token de autenticación');
  let userId: string | undefined;
  try {
    const { payload } = await jwtVerify(header.substring(7), options.signer.keys, { issuer: options.signer.issuer, audience: options.audience, algorithms: ['RS256'] });
    userId = payload.sub;
  } catch {
    throw new UnauthorizedError('Token inválido o caducado', 'TOKEN_INVALID');
  }
  const user = userId ? await prisma.iamUser.findUnique({ where: { Id: userId }, select: { IsOwner: true } }) : null;
  if (!user?.IsOwner) throw new ForbiddenError('Acceso restringido al propietario de la aplicación');
}

/** Qué servidor de aplicación y de base de datos usa AGHFailover ahora mismo; solo para el Owner. */
export async function failoverStatusRoutes(app: FastifyInstance, options: FailoverStatusRoutesOptions): Promise<void> {
  const settings = failoverSettings();
  const service = createFailoverStatusService({ settings, discovery: createDiscoveryClient(settings), connectedNode });
  app.get('/', async (request) => {
    await requireOwner(request, options);
    return { data: await service.status() };
  });
}
