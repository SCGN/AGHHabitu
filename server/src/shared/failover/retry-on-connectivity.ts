import { isReadOnlyError } from './active-database';
import { classifyDatabaseError } from './database-errors';
import { retryDelaysMs } from './pool-settings';

/** Operaciones de Prisma que no modifican datos: repetirlas es siempre seguro. */
const READ_OPERATIONS = new Set(['findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy']);
export const isReadOperation = (operation: string): boolean => READ_OPERATIONS.has(operation);

const NOT_CONNECTED_CODES = new Set(['P1001', 'P1002', 'ECONNREFUSED']);
const NOT_CONNECTED_MESSAGE = /can't reach database server|ECONNREFUSED/i;

/** ¿La consulta ni siquiera llegó a la base de datos (no se pudo establecer la conexión)? Solo entonces repetir una escritura no la duplica. */
export function isNotConnectedError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return (typeof code === 'string' && NOT_CONNECTED_CODES.has(code)) || (typeof message === 'string' && NOT_CONNECTED_MESSAGE.test(message));
}

export interface RetryOptions {
  /** `false` en escrituras: una conexión cortada a mitad (`P1017`, `P1008`) puede haber confirmado ya la escritura, y repetirla la duplicaría. */
  idempotent?: boolean;
}

/** Reintenta una operación cuando falla por una conexión de la base de datos caducada o cortada (p. ej. tras un tiempo inactiva). */
export async function retryOnConnectivityError<T>(
  operation: () => Promise<T>,
  delaysMs: readonly number[] = retryDelaysMs(),
  { idempotent = true }: RetryOptions = {},
): Promise<T> {
  for (const delay of delaysMs) {
    try {
      return await operation();
    } catch (error) {
      const kind = classifyDatabaseError(error);
      // Concurrencia (`40001`, `40P01`): la transacción se deshizo entera, repetirla es seguro también en escrituras.
      if (kind !== 'concurrency' && kind !== 'capacity') {
        if (kind !== 'connection' || isReadOnlyError(error)) throw error;
        if (!idempotent && !isNotConnectedError(error)) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return operation();
}
