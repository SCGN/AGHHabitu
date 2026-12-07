import type { Mail, Mailer } from './mailer';

export interface GmailApiOptions {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  /** `Nombre <correo>` o solo el correo: debe ser la cuenta de Gmail autorizada. */
  from: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const EXPIRY_MARGIN_MS = 60_000;

const singleLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();
const encodeWord = (value: string) => (/^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value).toString('base64')}?=`);

/** El nombre visible puede llevar tildes (RFC 2047); la dirección no se toca. */
function encodeAddress(address: string): string {
  const match = /^(.*)<([^>]+)>\s*$/.exec(singleLine(address));
  return match ? `${match[1]!.trim() ? `${encodeWord(match[1]!.trim().replace(/^"|"$/g, ''))} ` : ''}<${match[2]}>` : singleLine(address);
}

export function buildRawMessage(from: string, mail: Mail): string {
  const body = Buffer.from(mail.text, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
  return [
    `From: ${encodeAddress(from)}`,
    `To: ${singleLine(mail.to)}`,
    `Subject: ${encodeWord(singleLine(mail.subject))}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}

/**
 * Salida de correo por la API HTTPS de Gmail (puerto 443): sirve donde el SMTP saliente está bloqueado (Render gratuito).
 * El acceso se renueva con un token de refresco; los fallos no incluyen el cuerpo de la respuesta, que puede contener datos de la cuenta.
 */
export function createGmailApiMailer(options: GmailApiOptions): Mailer {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  let access: { token: string; expiresAt: number } | undefined;

  async function accessToken(): Promise<string> {
    if (access && access.expiresAt - EXPIRY_MARGIN_MS > now()) return access.token;
    const response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: options.clientId, client_secret: options.clientSecret, refresh_token: options.refreshToken, grant_type: 'refresh_token' }),
    });
    if (!response.ok) throw new Error(`Gmail: no se pudo renovar el acceso (HTTP ${response.status})`);
    const { access_token: token, expires_in: seconds } = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!token) throw new Error('Gmail: la renovación del acceso no devolvió token');
    access = { token, expiresAt: now() + (seconds ?? 3600) * 1000 };
    return token;
  }

  return {
    async send(mail: Mail): Promise<void> {
      const raw = Buffer.from(buildRawMessage(options.from, mail)).toString('base64url');
      const response = await fetchImpl(SEND_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
        body: JSON.stringify({ raw }),
      });
      if (!response.ok) {
        if (response.status === 401) access = undefined;
        throw new Error(`Gmail: envío rechazado (HTTP ${response.status})`);
      }
    },
  };
}
