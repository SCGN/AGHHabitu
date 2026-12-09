import { z } from 'zod';

/**
 * Ajustes de la conexión a la base de datos que el Owner de la plataforma fija desde GradualHQ para cada servidor.
 * Los `urlParam` se añaden a la URL de conexión (Prisma); el resto son de la propia aplicación. Un ajuste sin valor
 * no se toca: manda la `DATABASE_URL` configurada o el valor por defecto de Prisma.
 */
interface PoolSettingDefinition {
  label: string;
  description: string;
  unit: 'conexiones' | 's' | 'ms' | 'sentencias' | 'reintentos';
  min: number;
  max: number;
  /** Valor que se usa cuando no hay ajuste (`null`: lo decide Prisma según la máquina). */
  defaultValue: number | null;
  urlParam?: string;
}

export const POOL_SETTING_DEFINITIONS = {
  connectionLimit: {
    label: 'Conexiones máximas',
    description: 'Tamaño del pool de este servidor. La suma de todos los servidores (y de un pool retirado por cada uno al cambiar de conexión) no debe superar max_connections de PostgreSQL.',
    unit: 'conexiones',
    min: 1,
    max: 200,
    defaultValue: 5,
    urlParam: 'connection_limit',
  },
  poolTimeoutSeconds: {
    label: 'Espera de una conexión libre',
    description: 'Segundos que una consulta espera a que el pool tenga una conexión libre antes de fallar.',
    unit: 's',
    min: 0,
    max: 600,
    defaultValue: 10,
    urlParam: 'pool_timeout',
  },
  connectTimeoutSeconds: {
    label: 'Tiempo para conectar',
    description: 'Segundos que se espera a que la base de datos acepte una conexión nueva.',
    unit: 's',
    min: 1,
    max: 600,
    defaultValue: 5,
    urlParam: 'connect_timeout',
  },
  socketTimeoutSeconds: {
    label: 'Tiempo máximo de respuesta',
    description: 'Segundos que se espera a que la base de datos responda a una consulta ya enviada.',
    unit: 's',
    min: 1,
    max: 3600,
    defaultValue: null,
    urlParam: 'socket_timeout',
  },
  maxIdleConnectionLifetimeSeconds: {
    label: 'Vida de una conexión inactiva',
    description: 'Segundos tras los que se cierra una conexión del pool que nadie usa.',
    unit: 's',
    min: 0,
    max: 86_400,
    defaultValue: 300,
    urlParam: 'max_idle_connection_lifetime',
  },
  statementCacheSize: {
    label: 'Caché de sentencias',
    description: 'Sentencias preparadas que se guardan por conexión (0 la desactiva; necesario con algunos agrupadores).',
    unit: 'sentencias',
    min: 0,
    max: 10_000,
    defaultValue: 100,
    urlParam: 'statement_cache_size',
  },
  retryAttempts: {
    label: 'Reintentos ante conexión cortada',
    description: 'Veces que se repite una consulta cuando la conexión se corta (0 no reintenta).',
    unit: 'reintentos',
    min: 0,
    max: 5,
    defaultValue: 2,
  },
  retryBaseDelayMs: {
    label: 'Espera entre reintentos',
    description: 'Milisegundos antes del primer reintento; cada reintento espera cuatro veces más que el anterior.',
    unit: 'ms',
    min: 10,
    max: 10_000,
    defaultValue: 150,
  },
  clientGraceSeconds: {
    label: 'Gracia al cambiar de conexión',
    description: 'Segundos que el pool anterior sigue vivo para terminar sus consultas cuando se aplican nuevos ajustes o cambia el nodo.',
    unit: 's',
    min: 1,
    max: 600,
    defaultValue: 30,
  },
} as const satisfies Record<string, PoolSettingDefinition>;

export type PoolSettingKey = keyof typeof POOL_SETTING_DEFINITIONS;
export type PoolSettings = Partial<Record<PoolSettingKey, number>>;

const POOL_SETTING_KEYS = Object.keys(POOL_SETTING_DEFINITIONS) as PoolSettingKey[];

/** Cada ajuste es un entero dentro de su rango; claves desconocidas se rechazan. */
export const poolSettingsSchema = z
  .object(
    Object.fromEntries(
      POOL_SETTING_KEYS.map((key) => {
        const { min, max } = POOL_SETTING_DEFINITIONS[key];
        return [key, z.number().int().min(min).max(max).optional()];
      }),
    ) as Record<PoolSettingKey, z.ZodOptional<z.ZodNumber>>,
  )
  .strict();

/** Servidores configurables: el host y cada satélite por su clave de aplicación. */
export const POOL_SETTING_SCOPES = ['host', 'gradualhq-kanban', 'gradualhq-document', 'gradualhq-habitu'] as const;
export type PoolSettingScope = (typeof POOL_SETTING_SCOPES)[number];

/** Sin ajuste del Owner ni `connection_limit` en la URL, Prisma abriría `núcleos*2+1` conexiones por servidor: se fija un tope para repartir `max_connections`. */
const DEFAULT_CONNECTION_LIMIT = POOL_SETTING_DEFINITIONS.connectionLimit.defaultValue;

/** Añade a la URL de conexión los ajustes que Prisma lee de ella; el resto de parámetros de la URL se conservan. */
export function withPoolParams(url: string, settings: PoolSettings): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  for (const key of POOL_SETTING_KEYS) {
    const definition: PoolSettingDefinition = POOL_SETTING_DEFINITIONS[key];
    const value = settings[key];
    if (definition.urlParam && value !== undefined) parsed.searchParams.set(definition.urlParam, String(value));
  }
  if (!parsed.searchParams.has('connection_limit')) parsed.searchParams.set('connection_limit', String(DEFAULT_CONNECTION_LIMIT));
  return parsed.toString();
}

let current: PoolSettings = {};

export const currentPoolSettings = (): PoolSettings => current;

/** ¿Son iguales dos juegos de ajustes (sin importar el orden de las claves)? */
export const sameSettings = (a: PoolSettings, b: PoolSettings): boolean => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

export function setPoolSettings(settings: PoolSettings): void {
  current = { ...settings };
}

const valueOf = (key: PoolSettingKey): number => current[key] ?? (POOL_SETTING_DEFINITIONS[key].defaultValue as number);

/** Esperas previas a cada reintento: la base se cuadruplica en cada intento (150, 600… ms por defecto). */
export function retryDelaysMs(): number[] {
  return Array.from({ length: valueOf('retryAttempts') }, (_, attempt) => valueOf('retryBaseDelayMs') * 4 ** attempt);
}

export const clientGraceMs = (): number => valueOf('clientGraceSeconds') * 1000;
