import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { classifyDatabaseError } from './database-errors';
import { retryWithinBudget } from './retry-within-budget';

/**
 * Cola duradera local para escrituras que no pueden perderse mientras no hay nodo activo (manual de AGHFailover, §4.10).
 * Almacén SQLite en disco con fsync (`synchronous=FULL`), independiente de PostgreSQL; debe vivir en un volumen persistente.
 */

interface SqliteStatement {
  run(...params: unknown[]): unknown;
  all(...params: unknown[]): Record<string, unknown>[];
  get(...params: unknown[]): Record<string, unknown> | undefined;
}
interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}
// `node:sqlite` no está en los tipos de Node 20 que usa el repositorio.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (location: string) => SqliteDatabase };

/** Aplica una operación en PostgreSQL. Debe ser idempotente por `opId` (`INSERT … ON CONFLICT (op_id) DO NOTHING`). */
export type OutboxHandler<P = unknown> = (payload: P, opId: string) => Promise<void>;

export interface OutboxStats {
  pending: number;
  dead: number;
  /** Antigüedad (ms) de la operación pendiente más vieja; 0 si no hay ninguna. */
  oldestPendingAgeMs: number;
  /** Última vez (epoch ms) que se aplicó una operación; `null` si aún no ocurrió en este proceso. */
  lastAppliedAt: number | null;
}

export interface DurableOutboxOptions {
  /** Fichero SQLite (p. ej. `/data/outbox.db`). `:memory:` solo en tests. */
  file: string;
  handlers: Record<string, OutboxHandler<never>>;
  /** Presupuesto de reintento por operación en cada ciclo (≥ 150 s según el manual). */
  budgetMs?: number;
  intervalMs?: number;
  /** Antigüedad a partir de la cual se avisa en el log de que la cola no se vacía. */
  alertAgeMs?: number;
  /** Se llama ante un error de credenciales o de conexión para volver a pedir el nodo activo a AGHFailover. */
  onDatabaseError?: (error: unknown) => void | Promise<void>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  info?: (message: string) => void;
  warn?: (message: string) => void;
}

export interface DurableOutbox {
  /** Guarda la operación con fsync y devuelve su `opId`: solo entonces puede responderse «recibido». */
  enqueue(kind: string, payload: unknown): string;
  /** Un ciclo del worker: aplica en orden de creación hasta vaciar o hasta que no haya nodo activo. */
  drain(): Promise<void>;
  stats(): OutboxStats;
  start(): void;
  stop(): void;
  close(): void;
}

const DEFAULT_BUDGET_MS = 150_000;
const DEFAULT_INTERVAL_MS = 3000;
const DEFAULT_ALERT_AGE_MS = 5 * 60_000;
const ALERT_EVERY_MS = 60_000;
/** Un error que no es de conexión ni de datos (desconocido) no bloquea la cola para siempre: tras estos intentos la operación se aparta. */
const MAX_UNKNOWN_ERROR_ATTEMPTS = 5;

export function createDurableOutbox(options: DurableOutboxOptions): DurableOutbox {
  const { file, handlers, budgetMs = DEFAULT_BUDGET_MS, intervalMs = DEFAULT_INTERVAL_MS, alertAgeMs = DEFAULT_ALERT_AGE_MS } = options;
  const now = options.now ?? Date.now;
  const info = options.info ?? (() => undefined);
  const warn = options.warn ?? (() => undefined);

  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL');
  db.exec('PRAGMA synchronous=FULL');
  db.exec(`CREATE TABLE IF NOT EXISTS outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    op_id TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','dead')),
    last_error TEXT
  )`);

  const insert = db.prepare('INSERT INTO outbox (op_id, kind, payload, created_at) VALUES (?, ?, ?, ?)');
  const pendingRows = db.prepare("SELECT op_id, kind, payload, attempts FROM outbox WHERE status = 'pending' ORDER BY created_at, seq");
  const remove = db.prepare('DELETE FROM outbox WHERE op_id = ?');
  const markDead = db.prepare("UPDATE outbox SET status = 'dead', last_error = ?, attempts = attempts + 1 WHERE op_id = ?");
  const markAttempt = db.prepare('UPDATE outbox SET attempts = attempts + 1, last_error = ? WHERE op_id = ?');
  const statsRow = db.prepare(
    "SELECT SUM(status = 'pending') AS pending, SUM(status = 'dead') AS dead, MIN(CASE WHEN status = 'pending' THEN created_at END) AS oldest FROM outbox",
  );

  let timer: NodeJS.Timeout | undefined;
  let draining: Promise<void> | undefined;
  let lastAppliedAt: number | null = null;
  let lastAlertAt = Number.NEGATIVE_INFINITY;

  const errorSummary = (error: unknown): string => (error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 300) : 'error');

  function stats(): OutboxStats {
    const row = statsRow.get() ?? {};
    const oldest = typeof row.oldest === 'number' ? row.oldest : null;
    return { pending: Number(row.pending ?? 0), dead: Number(row.dead ?? 0), oldestPendingAgeMs: oldest === null ? 0 : Math.max(0, now() - oldest), lastAppliedAt };
  }

  function alertIfStuck(): void {
    const current = stats();
    if (current.pending === 0 || current.oldestPendingAgeMs < alertAgeMs || now() - lastAlertAt < ALERT_EVERY_MS) return;
    lastAlertAt = now();
    warn(`[DurableOutbox] La cola no se vacía: ${current.pending} pendiente(s), la más vieja con ${Math.round(current.oldestPendingAgeMs / 1000)} s.`);
  }

  async function applyOne(opId: string, kind: string, rawPayload: string, attempts: number): Promise<'applied' | 'dead' | 'stop'> {
    const handler = handlers[kind] as OutboxHandler<unknown> | undefined;
    if (!handler) {
      markDead.run(`Tipo de operación desconocido: ${kind}`, opId);
      return 'dead';
    }
    try {
      await retryWithinBudget(() => handler(JSON.parse(rawPayload), opId), {
        budgetMs,
        now,
        sleep: options.sleep,
        random: options.random,
        onRetry: (error) => options.onDatabaseError?.(error),
      });
      remove.run(opId);
      lastAppliedAt = now();
      return 'applied';
    } catch (error) {
      const kindOfError = classifyDatabaseError(error);
      if (kindOfError === 'data') {
        markDead.run(errorSummary(error), opId);
        warn(`[DurableOutbox] Operación ${opId} apartada (dead) por error de datos.`);
        return 'dead';
      }
      if (kindOfError === 'other' && attempts + 1 >= MAX_UNKNOWN_ERROR_ATTEMPTS) {
        markDead.run(errorSummary(error), opId);
        warn(`[DurableOutbox] Operación ${opId} apartada (dead) tras ${attempts + 1} intentos con error desconocido.`);
        return 'dead';
      }
      markAttempt.run(errorSummary(error), opId);
      if (kindOfError === 'credentials') await options.onDatabaseError?.(error);
      return 'stop';
    }
  }

  async function runCycle(): Promise<void> {
    for (const row of pendingRows.all()) {
      const outcome = await applyOne(String(row.op_id), String(row.kind), String(row.payload), Number(row.attempts));
      if (outcome === 'stop') break;
    }
    alertIfStuck();
  }

  return {
    enqueue(kind, payload) {
      if (!handlers[kind]) throw new Error(`Tipo de operación sin manejador: ${kind}`);
      const opId = randomUUID();
      insert.run(opId, kind, JSON.stringify(payload), now());
      return opId;
    },
    drain() {
      draining ??= runCycle().finally(() => {
        draining = undefined;
      });
      return draining;
    },
    stats,
    start() {
      if (timer) return;
      const { pending, dead } = stats();
      if (pending > 0 || dead > 0) info(`[DurableOutbox] Al arrancar: ${pending} pendiente(s), ${dead} apartada(s).`);
      timer = setInterval(() => void this.drain().catch((error) => warn(`[DurableOutbox] ${errorSummary(error)}`)), intervalMs);
      timer.unref();
      void this.drain().catch((error) => warn(`[DurableOutbox] ${errorSummary(error)}`));
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = undefined;
    },
    close() {
      this.stop();
      db.close();
    },
  };
}
