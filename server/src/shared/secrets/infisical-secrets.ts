import { fetchInfisicalSecret } from '../../modules/iam/infisical';

const SECRET_NAME_KEY = 'INFISICAL_SECRETS_NAME';
const DEFAULT_SECRET_NAME = 'SECRETS';
const VALID_VARIABLE = /^[A-Z][A-Z0-9_]*$/;
/** Las variables de arranque y las del sistema nunca se sobrescriben desde Infisical. */
const PROTECTED_PREFIXES = ['INFISICAL_'];
const PROTECTED_NAMES = new Set(['NODE_ENV', 'PATH', 'HOME', 'PORT']);

export interface SecretsLoadResult {
  /** Nombres de las variables incorporadas (nunca sus valores). */
  loaded: string[];
  /** Variables que ya estaban definidas y se respetan. */
  kept: string[];
  /** `true` si no hay configuración de Infisical (no se hizo nada). */
  disabled: boolean;
  /** Motivo si se intentó y no se pudo; no contiene valores. */
  error?: string;
}

export interface SecretsLoadOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  warn?: (message: string) => void;
}

function parseSecretsJson(raw: string): Record<string, string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // El mensaje nativo de JSON.parse puede citar parte del contenido: no se propaga.
    throw new Error('el valor de SECRETS no es JSON válido');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('el valor no es un objeto JSON');
  const secrets: Record<string, string> = {};
  for (const [name, value] of Object.entries(parsed)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') secrets[name] = String(value);
  }
  return secrets;
}

const isAllowedName = (name: string): boolean =>
  VALID_VARIABLE.test(name) && !PROTECTED_NAMES.has(name) && !PROTECTED_PREFIXES.some((prefix) => name.startsWith(prefix));

/**
 * Lee de Infisical el secreto `SECRETS` (un JSON con todas las variables sensibles de la app) y completa
 * `process.env` con lo que falte. Lo ya definido en el entorno manda, para poder anular un valor en un nodo.
 * Si Infisical falla, avisa sin valores y la app arranca con su entorno local.
 */
export async function loadInfisicalSecrets(options: SecretsLoadOptions = {}): Promise<SecretsLoadResult> {
  const env = options.env ?? process.env;
  const warn = options.warn ?? ((message: string) => console.warn(message));
  const clientId = env.INFISICAL_CLIENT_ID;
  const clientSecret = env.INFISICAL_CLIENT_SECRET;
  const projectId = env.INFISICAL_PROJECT_ID;
  if (!clientId || !clientSecret || !projectId) return { loaded: [], kept: [], disabled: true };

  try {
    const raw = await fetchInfisicalSecret({
      apiUrl: env.INFISICAL_API_URL || undefined,
      clientId,
      clientSecret,
      projectId,
      environment: env.INFISICAL_ENVIRONMENT || 'prod',
      secretPath: env.INFISICAL_SECRET_PATH || '/',
      secretName: env[SECRET_NAME_KEY] || DEFAULT_SECRET_NAME,
      fetchImpl: options.fetchImpl,
    });
    const loaded: string[] = [];
    const kept: string[] = [];
    for (const [name, value] of Object.entries(parseSecretsJson(raw))) {
      if (!isAllowedName(name)) continue;
      if (env[name] !== undefined && env[name] !== '') kept.push(name);
      else {
        env[name] = value;
        loaded.push(name);
      }
    }
    return { loaded, kept, disabled: false };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'error desconocido';
    warn(`⚠️ Infisical: no se pudieron cargar los secretos (${reason}); se usa el entorno local.`);
    return { loaded: [], kept: [], disabled: false, error: reason };
  }
}
