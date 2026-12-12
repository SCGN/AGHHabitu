import { classifyDatabaseError, isRetryableKind } from './database-errors';

export interface BudgetRetryOptions {
  /** Tiempo total máximo (no número de intentos): la conmutación puede tardar 70–130 s. */
  budgetMs: number;
  firstDelayMs?: number;
  maxDelayMs?: number;
  /** Llamada antes de cada reintento (p. ej. volver a consultar el nodo activo). */
  onRetry?: (error: unknown, attempt: number) => void | Promise<void>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Espera creciente con jitter, acotada por `maxDelayMs`. */
export const backoffWithJitterMs = (attempt: number, firstDelayMs: number, maxDelayMs: number, random: () => number): number =>
  Math.min(firstDelayMs * 2 ** attempt, maxDelayMs) + random() * firstDelayMs * 0.5;

/**
 * Repite `operation` mientras el error sea de conexión, concurrencia o saturación y quede presupuesto de tiempo.
 * Un error de datos, de credenciales o desconocido se propaga al instante (no mejora reintentando ni debe hacerse en bucle).
 * `operation` debe ser una transacción corta e idempotente.
 */
export async function retryWithinBudget<T>(operation: () => Promise<T>, options: BudgetRetryOptions): Promise<T> {
  const { budgetMs, firstDelayMs = 500, maxDelayMs = 8000, onRetry } = options;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;
  const deadline = now() + budgetMs;
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isRetryableKind(classifyDatabaseError(error)) || now() >= deadline) throw error;
      await onRetry?.(error, attempt);
      const wait = Math.min(backoffWithJitterMs(attempt, firstDelayMs, maxDelayMs, random), Math.max(0, deadline - now()));
      await sleep(wait);
    }
  }
}
