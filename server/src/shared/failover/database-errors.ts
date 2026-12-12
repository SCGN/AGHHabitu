/** Qué hacer ante un error de la base de datos (tabla 4.8 del manual de AGHFailover). */
export type DatabaseErrorKind =
  /** Nodo caído, cortado, en solo lectura o arrancando: reconectar y reintentar con espera creciente. */
  | 'connection'
  /** Concurrencia normal (`40001`, `40P01`): la transacción se deshizo; reintentarla entera. */
  | 'concurrency'
  /** Dato o restricción inválidos (`22xxx`, `23xxx`): reintentar no mejora; apartar la operación. */
  | 'data'
  /** El nodo activo usa otras credenciales o base (`28P01`, `3D000`): renovar credenciales, sin bucle. */
  | 'credentials'
  /** `53300` demasiadas conexiones: reintentar con jitter y pool pequeño. */
  | 'capacity'
  | 'other';

const SQLSTATE = /^[0-9A-Z]{5}$/;
const SQLSTATE_IN_MESSAGE = /(?:code|sqlstate)\D{0,4}([0-9A-Z]{5})\b/i;
const PRISMA_CONNECTION = new Set(['P1001', 'P1002', 'P1008', 'P1017']);
const PRISMA_CREDENTIALS = new Set(['P1000', 'P1003']);
const PRISMA_DATA = new Set(['P2000', 'P2002', 'P2003', 'P2004', 'P2005', 'P2006', 'P2011', 'P2012', 'P2014', 'P2019', 'P2020']);
const NETWORK_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNABORTED']);
const CONNECTION_MESSAGE =
  /read-only transaction|can't reach database server|connection (?:refused|reset|terminated|closed)|terminating connection|server closed the connection|timed out fetching a new connection|ECONNREFUSED|ECONNRESET|ETIMEDOUT/i;
const CREDENTIALS_MESSAGE = /password authentication failed|authentication failed against database|database "[^"]*" does not exist/i;

const stringOf = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/** SQLSTATE del error si el driver lo expone (`code`, `meta.code`, `cause`) o aparece en el mensaje de Prisma. */
export function sqlStateOf(error: unknown, depth = 0): string | undefined {
  if (typeof error !== 'object' || error === null || depth > 2) return undefined;
  const { code, message, meta, cause } = error as { code?: unknown; message?: unknown; meta?: { code?: unknown }; cause?: unknown };
  for (const candidate of [stringOf(meta?.code), stringOf(code)]) if (candidate && SQLSTATE.test(candidate) && !/^P\d{4}$/.test(candidate)) return candidate;
  const fromMessage = stringOf(message)?.match(SQLSTATE_IN_MESSAGE)?.[1];
  if (fromMessage && !/^P\d{4}$/.test(fromMessage)) return fromMessage.toUpperCase();
  return sqlStateOf(cause, depth + 1);
}

function prismaCodeOf(error: unknown): string | undefined {
  const code = typeof error === 'object' && error !== null ? stringOf((error as { code?: unknown }).code) : undefined;
  return code && /^P\d{4}$/.test(code) ? code : undefined;
}

export function classifyDatabaseError(error: unknown): DatabaseErrorKind {
  if (typeof error !== 'object' || error === null) return 'other';
  const state = sqlStateOf(error);
  const prisma = prismaCodeOf(error);
  const networkCode = stringOf((error as { code?: unknown }).code);
  const message = stringOf((error as { message?: unknown }).message) ?? '';

  if (state === '28P01' || state === '3D000' || state === '28000' || (prisma && PRISMA_CREDENTIALS.has(prisma)) || CREDENTIALS_MESSAGE.test(message)) return 'credentials';
  if (state === '53300') return 'capacity';
  if (state === '40001' || state === '40P01') return 'concurrency';
  if (state && (state.startsWith('22') || state.startsWith('23'))) return 'data';
  if (state === '25006' || state === '57P01' || state === '57P02' || state === '57P03' || state?.startsWith('08')) return 'connection';
  if (prisma && PRISMA_CONNECTION.has(prisma)) return 'connection';
  if (prisma && PRISMA_DATA.has(prisma)) return 'data';
  if ((networkCode && NETWORK_CODES.has(networkCode)) || CONNECTION_MESSAGE.test(message)) return 'connection';
  return 'other';
}

/** ¿Hay que volver a pedir a AGHFailover el nodo activo (caída, solo lectura o credenciales de otro nodo)? */
export const needsActiveNodeRefresh = (error: unknown): boolean => {
  const kind = classifyDatabaseError(error);
  return kind === 'connection' || kind === 'credentials';
};

/** ¿Merece reintentarse la operación (conexión, concurrencia o saturación)? Las credenciales y los datos no. */
export const isRetryableKind = (kind: DatabaseErrorKind): boolean => kind === 'connection' || kind === 'concurrency' || kind === 'capacity';
