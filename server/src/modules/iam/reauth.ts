import type { Db as Database } from '../../shared/prisma';
import { ForbiddenError, UnauthorizedError } from '../../platform/errors';
import { verifyPassword } from './password';

type Db = Pick<Database, 'iamUser' | 'iamEvent'>;

export const REAUTH_MAX_FAILURES = 5;
export const REAUTH_WINDOW_MS = 10 * 60_000;

/** Tope de fallos por usuario (además del límite por IP): `type` es el evento auditado en cada fallo. */
export async function assertNotLocked(prisma: Pick<Database, 'iamEvent'>, userId: string, type: string, now: Date): Promise<void> {
  const failures = await prisma.iamEvent.count({ where: { UserId: userId, EventType: type, CreatedAt: { gt: new Date(now.getTime() - REAUTH_WINDOW_MS) } } });
  if (failures >= REAUTH_MAX_FAILURES) throw new ForbiddenError('Demasiados intentos: espera unos minutos', 'REAUTH_LOCKED');
}

export const recordFailure = (prisma: Pick<Database, 'iamEvent'>, userId: string, type: string, now: Date) =>
  prisma.iamEvent.create({ data: { UserId: userId, EventType: type, CreatedAt: now } });

/** Confirma la contraseña del usuario antes de una acción sensible; los fallos se cuentan y se auditan. */
export async function reauthenticate(prisma: Db, userId: string, password: string, now: Date, message = 'La contraseña no es correcta', code = 'REAUTH_FAILED'): Promise<void> {
  await assertNotLocked(prisma, userId, 'reauth_failed', now);
  const user = await prisma.iamUser.findUniqueOrThrow({ where: { Id: userId } });
  if (!user.PasswordHash || !(await verifyPassword(user.PasswordHash, password))) {
    await recordFailure(prisma, userId, 'reauth_failed', now);
    throw new UnauthorizedError(message, code);
  }
}
