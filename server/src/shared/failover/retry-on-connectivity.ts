import { isConnectivityError, isReadOnlyError } from './active-database';
import { retryDelaysMs } from './pool-settings';

/** Reintenta una operación cuando falla por una conexión de la base de datos caducada o cortada (p. ej. tras un tiempo inactiva). */
export async function retryOnConnectivityError<T>(operation: () => Promise<T>, delaysMs: readonly number[] = retryDelaysMs()): Promise<T> {
  for (const delay of delaysMs) {
    try {
      return await operation();
    } catch (error) {
      if (!isConnectivityError(error) || isReadOnlyError(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return operation();
}
