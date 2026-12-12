import { Prisma } from '@prisma/client';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { classifyDatabaseError } from './database-errors';
import { isNotConnectedError } from './retry-on-connectivity';

/**
 * Escrituras de negocio durante un corte de la base de datos (manual de AGHFailover, §4.10).
 * Con la base sana cada escritura va directa y nada cambia. Si falla porque no hay nodo activo, se guarda en la cola duradera
 * y se responde «recibido»; el worker la aplica al volver el nodo, una sola vez (ids generados por la app + P2002/P2025 como éxito).
 */

export const QUEUED_WRITE_KIND = 'prisma_write';

const WRITE_OPERATIONS = new Set(['create', 'createMany', 'update', 'updateMany', 'upsert', 'delete', 'deleteMany']);
const ATOMIC_OPERATORS = new Set(['increment', 'decrement', 'multiply', 'divide', 'push']);

/** Modelos que necesitan la base en el momento (identidad, nonces, idempotencia de eventos, outbox propio): nunca se encolan. */
const NEVER_QUEUED = /^(Iam|Outbox)/;
const NEVER_QUEUED_MODELS = new Set(['RequestNonce', 'ProcessedEvent']);

export interface ModelMeta {
  name: string;
  /** `true` si la clave primaria es un String con valor por defecto generado (uuid): la app puede fijarlo antes de escribir. */
  generatedStringId?: string;
}

export interface QueuedWrite {
  model: string;
  operation: string;
  args: unknown;
  /** Contexto de la petición que hay que restaurar al aplicarla (p. ej. la aplicación cliente de Document). */
  context?: unknown;
}

export interface OutageWriteQueueOptions {
  models: ReadonlyMap<string, ModelMeta>;
  /** Guarda la operación en la cola duradera; lanza si no puede. */
  enqueue: (write: QueuedWrite) => void;
  captureContext?: () => unknown;
  warn?: (message: string) => void;
  /** Modelos adicionales que no deben encolarse (variable `OUTBOX_EXCLUDE_MODELS`). */
  excludeModels?: ReadonlySet<string>;
}

export interface InterceptCall {
  model?: string;
  operation: string;
  args: unknown;
  inTransaction: boolean;
  execute: (args: unknown) => Promise<unknown>;
}

type Json = Record<string, unknown>;
const replaying = new AsyncLocalStorage<true>();

/** Marca la ejecución como repetición desde la cola: no vuelve a encolarse si falla. */
export const runAsReplay = <T>(fn: () => T): T => replaying.run(true, fn);

/** Metadatos de los modelos a partir del DMMF de Prisma. */
export function modelsFromDmmf(): Map<string, ModelMeta> {
  const result = new Map<string, ModelMeta>();
  for (const model of Prisma.dmmf.datamodel.models) {
    const id = model.fields.find((field) => field.isId);
    const defaultName = id?.default && typeof id.default === 'object' && 'name' in id.default ? String(id.default.name) : '';
    const defaultArgs = id?.default && typeof id.default === 'object' && 'args' in id.default ? JSON.stringify(id.default.args) : '';
    const isUuid = defaultName.startsWith('uuid') || (defaultName === 'dbgenerated' && /uuid/i.test(defaultArgs));
    result.set(model.name, { name: model.name, generatedStringId: id && id.type === 'String' && isUuid ? id.name : undefined });
  }
  return result;
}

const TAG = '$t';

/** JSON que conserva Date, BigInt, Bytes, Decimal y los nulos de Prisma; devuelve `undefined` si hay algo que no sabe conservar. */
export function serializeArgs(value: unknown): string | undefined {
  let unsupported = false;
  const text = JSON.stringify(value, function (this: Json, key: string, current: unknown) {
    const raw = this[key];
    if (typeof raw === 'bigint') return { [TAG]: 'bigint', v: raw.toString() };
    if (raw instanceof Date) return { [TAG]: 'date', v: raw.toISOString() };
    if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) return { [TAG]: 'bytes', v: Buffer.from(raw).toString('base64') };
    if (Prisma.Decimal.isDecimal(raw)) return { [TAG]: 'decimal', v: String(raw) };
    if (raw === Prisma.DbNull) return { [TAG]: 'dbnull' };
    if (raw === Prisma.JsonNull) return { [TAG]: 'jsonnull' };
    if (raw === Prisma.AnyNull) return { [TAG]: 'anynull' };
    if (typeof raw === 'function' || typeof raw === 'symbol') unsupported = true;
    if (raw && typeof raw === 'object' && !Array.isArray(raw) && Object.getPrototypeOf(raw) !== Object.prototype && Object.getPrototypeOf(raw) !== null) unsupported = true;
    return current;
  });
  return unsupported ? undefined : text;
}

export function deserializeArgs(text: string): unknown {
  return JSON.parse(text, (_key, value: unknown) => {
    if (!value || typeof value !== 'object' || !(TAG in value)) return value;
    const { [TAG]: tag, v } = value as { [TAG]: string; v?: string };
    switch (tag) {
      case 'bigint': return BigInt(v as string);
      case 'date': return new Date(v as string);
      case 'bytes': return Buffer.from(v as string, 'base64');
      case 'decimal': return new Prisma.Decimal(v as string);
      case 'dbnull': return Prisma.DbNull;
      case 'jsonnull': return Prisma.JsonNull;
      case 'anynull': return Prisma.AnyNull;
      default: return value;
    }
  });
}

const hasAtomicOperator = (data: unknown): boolean =>
  !!data && typeof data === 'object' && Object.values(data as Json).some((field) => !!field && typeof field === 'object' && Object.keys(field).some((key) => ATOMIC_OPERATORS.has(key)));

/** Fija el id (uuid) en las filas que se crean: repetir la creación tras un COMMIT dudoso choca con la clave y no duplica. */
function withGeneratedIds(operation: string, args: Json, idField: string | undefined): Json {
  if (!idField) return args;
  const fill = (row: unknown): unknown => (row && typeof row === 'object' && (row as Json)[idField] === undefined ? { ...(row as Json), [idField]: randomUUID() } : row);
  if (operation === 'create') return { ...args, data: fill(args.data) };
  if (operation === 'createMany') return { ...args, data: Array.isArray(args.data) ? args.data.map(fill) : fill(args.data) };
  if (operation === 'upsert') return { ...args, create: fill(args.create) };
  return args;
}

const rowsOf = (data: unknown): unknown[] => (Array.isArray(data) ? data : [data]);

/** Todas las filas que crea la operación llevan ya su clave: repetirla es inofensivo. */
function createsAreKeyed(operation: string, args: Json, idField: string | undefined): boolean {
  if (operation === 'create') return !!idField || false;
  if (operation === 'createMany') return !!idField && rowsOf(args.data).every((row) => !!row && (row as Json)[idField] !== undefined);
  return true;
}

/** ¿Repetir esta operación tras un COMMIT dudoso deja el mismo resultado? (valores, no incrementos; creaciones con clave propia). */
function isReplaySafe(operation: string, args: Json, idField: string | undefined): boolean {
  if (operation === 'update' || operation === 'updateMany') return !hasAtomicOperator(args.data);
  if (operation === 'upsert') return !hasAtomicOperator(args.update) && (idField ? true : false);
  if (operation === 'create' || operation === 'createMany') return createsAreKeyed(operation, args, idField);
  return true;
}

/** Respuesta provisional («recibido»): lo que se sabe de la fila sin haber leído la base. */
function receivedResult(operation: string, args: Json): unknown {
  switch (operation) {
    case 'create': return { ...(args.data as Json) };
    case 'update': return { ...(args.where as Json), ...(args.data as Json) };
    case 'upsert': return { ...(args.where as Json), ...(args.create as Json) };
    case 'delete': return { ...(args.where as Json) };
    default: return { count: rowsOf(args.data).length };
  }
}

export function createOutageWriteQueue(options: OutageWriteQueueOptions) {
  const warn = options.warn ?? (() => undefined);

  const isQueueable = (call: InterceptCall): call is InterceptCall & { model: string } =>
    !!call.model &&
    WRITE_OPERATIONS.has(call.operation) &&
    !call.inTransaction &&
    !replaying.getStore() &&
    !NEVER_QUEUED.test(call.model) &&
    !NEVER_QUEUED_MODELS.has(call.model) &&
    !options.excludeModels?.has(call.model);

  return {
    async intercept(call: InterceptCall): Promise<unknown> {
      if (!isQueueable(call)) return call.execute(call.args);
      const idField = options.models.get(call.model)?.generatedStringId;
      const args = withGeneratedIds(call.operation, (call.args ?? {}) as Json, idField);
      try {
        return await call.execute(args);
      } catch (error) {
        if (classifyDatabaseError(error) !== 'connection') throw error;
        // Sin conexión no se escribió nada; con la conexión cortada a mitad, solo se repite lo que no puede duplicar ni sumar dos veces.
        if (!isNotConnectedError(error) && !isReplaySafe(call.operation, args, idField)) throw error;
        const text = serializeArgs(args);
        if (text === undefined) throw error;
        try {
          options.enqueue({ model: call.model, operation: call.operation, args: text, context: options.captureContext?.() });
        } catch (enqueueError) {
          warn(`[OutageWriteQueue] No se pudo encolar ${call.model}.${call.operation}: ${enqueueError instanceof Error ? enqueueError.message : 'error'}`);
          throw error;
        }
        warn(`[OutageWriteQueue] Sin nodo activo: ${call.model}.${call.operation} guardado en la cola duradera.`);
        return receivedResult(call.operation, args);
      }
    },
  };
}

export type OutageWriteQueue = ReturnType<typeof createOutageWriteQueue>;

/** Aplica una escritura de la cola. Éxito si ya estaba aplicada (clave duplicada al crear, fila inexistente al actualizar o borrar). */
export async function applyQueuedWrite(
  write: QueuedWrite,
  delegateOf: (model: string) => Record<string, (args: unknown) => Promise<unknown>>,
  runInContext?: (context: unknown, fn: () => Promise<void>) => Promise<void>,
): Promise<void> {
  const args = deserializeArgs(write.args as string) as Json;
  const execute = async () => {
    try {
      await runAsReplay(() => delegateOf(write.model)[write.operation]!(write.operation === 'createMany' ? { ...args, skipDuplicates: true } : args));
    } catch (error) {
      const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
      const alreadyApplied = (write.operation === 'create' || write.operation === 'upsert') && code === 'P2002';
      const rowGone = (write.operation === 'update' || write.operation === 'delete') && code === 'P2025';
      if (!alreadyApplied && !rowGone) throw error;
    }
  };
  if (runInContext && write.context !== undefined && write.context !== null) await runInContext(write.context, execute);
  else await execute();
}
