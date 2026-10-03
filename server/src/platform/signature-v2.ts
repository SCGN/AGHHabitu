import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

/**
 * Firma v2 de las llamadas servicio-a-servicio. Frente a la v1 (secreto global, `timestamp.body`):
 * identifica a la app emisora, cubre método, ruta y nonce, y cada app firma con un secreto propio derivado en el host.
 */
export const V2_HEADERS = {
  appId: 'x-gradualhq-app-id',
  keyVersion: 'x-gradualhq-key-version',
  timestamp: 'x-gradualhq-timestamp',
  nonce: 'x-gradualhq-nonce',
  signature: 'x-gradualhq-signature',
} as const;

/** `appId` con el que firma el host cuando llama a una app. */
export const HOST_APP_ID = 'gradualhq';
export const SIGNATURE_TOLERANCE_MS = 5 * 60 * 1000;
/** Los nonces se guardan más allá de la tolerancia para que ninguna repetición válida en el tiempo pase el filtro. */
export const NONCE_RETENTION_MS = 2 * SIGNATURE_TOLERANCE_MS;

const NONCE_PATTERN = /^[A-Za-z0-9-]{16,64}$/;

export interface SignedRequestParts {
  appId: string;
  keyVersion: number;
  timestamp: string;
  nonce: string;
  method: string;
  path: string;
  body: string;
}

/** Secreto de una app: solo el host conoce el maestro; cada app recibe únicamente el suyo. */
export function deriveAppSecret(master: string, appKey: string, keyVersion: number): string {
  return createHmac('sha256', master).update(`${appKey}|v${keyVersion}`).digest('hex');
}

/** Ruta tal como la ve el receptor: sin host, con la query ordenada por clave. */
export function canonicalPath(url: string): string {
  const parsed = new URL(url, 'http://canonical.invalid');
  const query = [...parsed.searchParams.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const search = new URLSearchParams(query).toString();
  return search ? `${parsed.pathname}?${search}` : parsed.pathname;
}

export function canonicalString(parts: SignedRequestParts): string {
  const bodyHash = createHash('sha256').update(parts.body).digest('hex');
  return ['v2', parts.appId, parts.keyVersion, parts.timestamp, parts.nonce, parts.method.toUpperCase(), canonicalPath(parts.path), bodyHash].join('\n');
}

export function signV2(secret: string, parts: SignedRequestParts): string {
  return createHmac('sha256', secret).update(canonicalString(parts)).digest('hex');
}

export interface SignV2Input {
  appId: string;
  keyVersion: number;
  method: string;
  path: string;
  body: string;
  now?: number;
  nonce?: string;
}

export function signedHeadersV2(secret: string, input: SignV2Input): Record<string, string> {
  const parts: SignedRequestParts = {
    appId: input.appId,
    keyVersion: input.keyVersion,
    timestamp: String(input.now ?? Date.now()),
    nonce: input.nonce ?? randomUUID(),
    method: input.method,
    path: input.path,
    body: input.body,
  };
  return {
    [V2_HEADERS.appId]: parts.appId,
    [V2_HEADERS.keyVersion]: String(parts.keyVersion),
    [V2_HEADERS.timestamp]: parts.timestamp,
    [V2_HEADERS.nonce]: parts.nonce,
    [V2_HEADERS.signature]: signV2(secret, parts),
  };
}

export interface V2Headers {
  appId: string;
  keyVersion: number;
  timestamp: string;
  nonce: string;
  signature: string;
}

const header = (headers: Record<string, unknown>, name: string) => {
  const value = headers[name];
  return typeof value === 'string' ? value : undefined;
};

/** null si la petición no es v2 (sin `x-gradualhq-app-id`); lanza si es v2 pero sus cabeceras están mal formadas. */
export function readV2Headers(headers: Record<string, unknown>): V2Headers | null {
  const appId = header(headers, V2_HEADERS.appId);
  if (appId === undefined) return null;
  const keyVersion = Number(header(headers, V2_HEADERS.keyVersion));
  const timestamp = header(headers, V2_HEADERS.timestamp) ?? '';
  const nonce = header(headers, V2_HEADERS.nonce) ?? '';
  const signature = header(headers, V2_HEADERS.signature) ?? '';
  if (!appId || !Number.isInteger(keyVersion) || keyVersion < 1 || !NONCE_PATTERN.test(nonce) || !signature) {
    throw new Error('Cabeceras de firma v2 incompletas o mal formadas');
  }
  return { appId, keyVersion, timestamp, nonce, signature };
}

export function verifyV2(
  secret: string,
  signed: V2Headers,
  request: { method: string; path: string; body: string },
  now: number = Date.now(),
): boolean {
  const ts = Number(signed.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > SIGNATURE_TOLERANCE_MS) return false;
  const expected = Buffer.from(signV2(secret, { ...signed, ...request }), 'hex');
  const received = Buffer.from(signed.signature, 'hex');
  return expected.length === received.length && timingSafeEqual(expected, received);
}
