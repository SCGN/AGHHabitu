import { config } from '../../config';
import { authConfigWarnings } from './auth-config-warnings';
import { createGmailApiMailer } from './gmail-mailer';
import { fetchInfisicalSecret } from './infisical';
import type { Mailer } from './mailer';

/** Remitente: `EMAIL_FROM_NAME <EMAIL_FROM>` si existen; si no, `SMTP_FROM`. */
export function smtpFrom(): string {
  return config.EMAIL_FROM ? (config.EMAIL_FROM_NAME ? `${config.EMAIL_FROM_NAME} <${config.EMAIL_FROM}>` : config.EMAIL_FROM) : config.SMTP_FROM;
}

/** Correo por la API de Gmail si están las tres credenciales; si no, `undefined` y se usa SMTP. */
export function gmailApiMailer(): Mailer | undefined {
  const { GMAIL_CLIENT_ID: clientId, GMAIL_CLIENT_SECRET: clientSecret, GMAIL_REFRESH_TOKEN: refreshToken } = config;
  return clientId && clientSecret && refreshToken ? createGmailApiMailer({ clientId, clientSecret, refreshToken, from: smtpFrom() }) : undefined;
}

/** Función que pide un secreto a Infisical, o `undefined` si faltan las credenciales de la Machine Identity o el nombre del secreto. */
export function infisicalSecret(secretName: string | undefined): (() => Promise<string>) | undefined {
  const { INFISICAL_CLIENT_ID_GOOGLE: clientId, INFISICAL_CLIENT_SECRET_GOOGLE: clientSecret, INFISICAL_PROJECT_ID_GOOGLE: projectId } = config;
  if (!clientId || !clientSecret || !projectId || !secretName) return undefined;
  return () =>
    fetchInfisicalSecret({
      apiUrl: config.INFISICAL_API_URL_GOOGLE,
      clientId,
      clientSecret,
      projectId,
      environment: config.INFISICAL_ENVIRONMENT_GOOGLE ?? 'dev',
      secretPath: config.INFISICAL_SECRET_PATH_GOOGLE ?? '/',
      secretName,
    });
}

/** Contraseña SMTP desde Infisical (solo si `SMTP_PASSWORD` está vacío). */
export const infisicalSmtpPassword = () => (config.SMTP_PASSWORD ? undefined : infisicalSecret(config.INFISICAL_SECRET_SMTP_PASSWORD_GOOGLE));

/** Verificador de Google si hay `GOOGLE_CLIENT_ID` y una fuente para el secreto (variable o Infisical); si no, `undefined`. */
export function googleSecretResolver(): (() => Promise<string>) | undefined {
  if (!config.GOOGLE_CLIENT_ID) return undefined;
  if (config.GOOGLE_CLIENT_SECRET) {
    const secret = config.GOOGLE_CLIENT_SECRET;
    return async () => secret;
  }
  return infisicalSecret(config.INFISICAL_SECRET_GOOGLE_CLIENT_SECRET);
}

export function logAuthConfigWarnings(): void {
  authConfigWarnings({
    production: config.NODE_ENV === 'production',
    googleClientId: Boolean(config.GOOGLE_CLIENT_ID),
    googleSecret: Boolean(config.GOOGLE_CLIENT_SECRET || infisicalSecret(config.INFISICAL_SECRET_GOOGLE_CLIENT_SECRET)),
    smtpHost: Boolean(config.SMTP_HOST || gmailApiMailer()),
    smtpPassword: Boolean(config.SMTP_PASSWORD || infisicalSmtpPassword() || gmailApiMailer()),
  }).forEach((warning) => console.warn(warning));
}
