import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { UnauthorizedError } from '../../platform/errors';

export interface GoogleProfile {
  subject: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

export interface GoogleVerifier {
  verifyCode(code: string, nonce?: string): Promise<GoogleProfile>;
}

export interface GoogleVerifierOptions {
  clientId: string;
  /** Secreto del cliente OAuth: se pide al usarlo (p. ej. a Infisical) y no sale nunca del servidor. */
  resolveSecret: () => Promise<string>;
  fetchImpl?: typeof fetch;
  keys?: JWTVerifyGetKey;
}

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/**
 * Flujo «Authorization Code con popup» (`postmessage`): el navegador obtiene un código de un solo uso con Google Identity Services;
 * aquí se canjea con el secreto del cliente y se valida el `id_token` (firma RS256 de Google, emisor, audiencia y nonce si se envió).
 */
export function createGoogleVerifier(options: GoogleVerifierOptions): GoogleVerifier {
  const fetchImpl = options.fetchImpl ?? fetch;
  const keys = options.keys ?? createRemoteJWKSet(new URL(CERTS_URL));
  const invalid = () => new UnauthorizedError('No se ha podido validar el acceso con Google', 'GOOGLE_INVALID');

  return {
    async verifyCode(code, nonce) {
      try {
        const response = await fetchImpl(TOKEN_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code, client_id: options.clientId, client_secret: await options.resolveSecret(), redirect_uri: 'postmessage', grant_type: 'authorization_code' }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw invalid();
        const { id_token: idToken } = (await response.json()) as { id_token?: string };
        if (!idToken) throw invalid();
        const { payload } = await jwtVerify(idToken, keys, { issuer: ISSUERS, audience: options.clientId, algorithms: ['RS256'] });
        if (!payload.sub || typeof payload.email !== 'string') throw invalid();
        if (nonce && payload.nonce !== nonce) throw invalid();
        return { subject: payload.sub, email: payload.email, emailVerified: payload.email_verified === true, name: typeof payload.name === 'string' ? payload.name : undefined };
      } catch (error) {
        throw error instanceof UnauthorizedError ? error : invalid();
      }
    },
  };
}
