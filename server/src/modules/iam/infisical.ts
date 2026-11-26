export interface InfisicalSecretOptions {
  /** Instancia propia; sin ella, Infisical Cloud. */
  apiUrl?: string;
  clientId: string;
  clientSecret: string;
  projectId: string;
  environment: string;
  secretPath: string;
  secretName: string;
  fetchImpl?: typeof fetch;
}

const CLOUD_URL = 'https://app.infisical.com';
const TIMEOUT_MS = 10_000;

async function call(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<unknown> {
  const response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Infisical respondió ${response.status}`);
  return response.json();
}

/** Lee un secreto con una Machine Identity (Universal Auth). El valor no se registra ni viaja en el mensaje de error. */
export async function fetchInfisicalSecret(options: InfisicalSecretOptions): Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const base = (options.apiUrl || CLOUD_URL).replace(/\/+$/, '');
  const login = (await call(fetchImpl, `${base}/api/v1/auth/universal-auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId: options.clientId, clientSecret: options.clientSecret }),
  })) as { accessToken?: string };
  if (!login.accessToken) throw new Error('Infisical no devolvió token de acceso');

  const query = new URLSearchParams({ workspaceId: options.projectId, environment: options.environment, secretPath: options.secretPath });
  const secret = (await call(fetchImpl, `${base}/api/v3/secrets/raw/${encodeURIComponent(options.secretName)}?${query}`, {
    headers: { authorization: `Bearer ${login.accessToken}` },
  })) as { secret?: { secretValue?: string } };
  const value = secret.secret?.secretValue;
  if (!value) throw new Error(`El secreto ${options.secretName} está vacío o no existe`);
  return value;
}
