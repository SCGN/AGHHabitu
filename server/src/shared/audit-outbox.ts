import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createDurableOutbox, type DurableOutbox } from './failover/durable-outbox';
import { prisma, setOutageWriteEnqueue } from './prisma';
import { applyQueuedWrite, QUEUED_WRITE_KIND, type QueuedWrite } from './failover/outage-write-queue';
import { databaseFailover } from './database-failover';

/** Evento de auditoría (`iam_events`) que no debe perderse aunque no haya nodo activo de PostgreSQL. */
export interface AuditEventPayload {
  userId: string | null;
  eventType: string;
  /** ISO 8601; si falta se usa el momento del encolado. */
  createdAt: string;
  ipHash?: string | null;
  userAgent?: string | null;
  metadata?: Prisma.InputJsonObject;
}

/** Espera máxima de quien audita a que la operación se aplique: pasado el plazo se responde «recibido» y el worker sigue en segundo plano. */
const SETTLE_WAIT_MS = 2000;

const outboxDirectory = (): string => process.env.OUTBOX_DIR?.trim() || path.join(process.cwd(), 'data', 'outbox');

/** `INSERT … ON CONFLICT (op_id) DO NOTHING`: un reintento tras un COMMIT dudoso no duplica el evento. */
async function applyAuditEvent(payload: AuditEventPayload, opId: string): Promise<void> {
  await prisma.iamEvent.createMany({
    skipDuplicates: true,
    data: [
      {
        OpId: opId,
        UserId: payload.userId,
        EventType: payload.eventType,
        CreatedAt: new Date(payload.createdAt),
        IpHash: payload.ipHash ?? null,
        UserAgent: payload.userAgent ?? null,
        Metadata: payload.metadata ?? {},
      },
    ],
  });
}

const applyQueuedPrismaWrite = (write: QueuedWrite): Promise<void> =>
  applyQueuedWrite(write, (model) => (prisma as unknown as Record<string, Record<string, (args: unknown) => Promise<unknown>>>)[model.charAt(0).toLowerCase() + model.slice(1)]!);

let outbox: DurableOutbox | undefined;

function auditOutbox(): DurableOutbox {
  outbox ??= createDurableOutbox({
    file: path.join(outboxDirectory(), 'outbox.db'),
    handlers: { iam_event: applyAuditEvent, [QUEUED_WRITE_KIND]: applyQueuedPrismaWrite },
    budgetMs: Number(process.env.OUTBOX_BUDGET_MS) || undefined,
    onDatabaseError: (error) => databaseFailover?.onError(error),
    info: (message) => console.log(message),
    warn: (message) => console.warn(message),
  });
  return outbox;
}

/** Arranca el worker de la cola (reanuda lo que quedó en disco tras un reinicio). */
export function startAuditOutbox(): void {
  try {
    const queue = auditOutbox();
    queue.start();
    if (process.env.OUTBOX_WRITES !== 'false') setOutageWriteEnqueue((write) => void queue.enqueue(QUEUED_WRITE_KIND, write));
  } catch (error) {
    console.error('[DurableOutbox] No se pudo abrir la cola duradera: los eventos de auditoría se escribirán directamente.', error);
  }
}

export function stopAuditOutbox(): void {
  setOutageWriteEnqueue(undefined);
  outbox?.close();
  outbox = undefined;
}

export const auditOutboxStats = () => auditOutbox().stats();

/** Un ciclo del worker ahora mismo (apagado ordenado y pruebas). */
export const drainAuditOutbox = (): Promise<void> => auditOutbox().drain();

/**
 * Guarda el evento en la cola local (fsync) y lo aplica en cuanto hay nodo activo. Responde «recibido» en cuanto está en disco:
 * espera a PostgreSQL como mucho `SETTLE_WAIT_MS`, nunca el tiempo de una conmutación.
 */
export async function recordAuditEvent(event: Omit<AuditEventPayload, 'createdAt'> & { createdAt?: Date }): Promise<void> {
  const payload: AuditEventPayload = { ...event, createdAt: (event.createdAt ?? new Date()).toISOString() };
  let queue: DurableOutbox;
  try {
    queue = auditOutbox();
    queue.enqueue('iam_event', payload);
  } catch (error) {
    console.error('[DurableOutbox] Cola no disponible; escritura directa del evento de auditoría.', error instanceof Error ? error.message : error);
    await applyAuditEvent(payload, randomUUID());
    return;
  }
  let timer: NodeJS.Timeout | undefined;
  const settleWindow = new Promise<void>((resolve) => (timer = setTimeout(resolve, SETTLE_WAIT_MS)));
  try {
    await Promise.race([queue.drain().catch(() => undefined), settleWindow]);
  } finally {
    clearTimeout(timer);
  }
}
