import { config } from '../../config';
import { fetchInfisicalSecret } from './infisical';

/** Remitente: `EMAIL_FROM_NAME <EMAIL_FROM>` si existen; si no, `SMTP_FROM`. */
export function smtpFrom(): string {
  return config.EMAIL_FROM ? (config.EMAIL_FROM_NAME ? `${config.EMAIL_FROM_NAME} <${config.EMAIL_FROM}>` : config.EMAIL_FROM) : config.SMTP_FROM;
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

export interface AuthConfigState {
  production: boolean;
  googleClientId: boolean;
  googleSecret: boolean;
  smtpHost: boolean;
  smtpPassword: boolean;
}

/** Configuración incompleta que desactiva el acceso con Google o el correo sin dejar rastro: se avisa una vez al arrancar. */
export function authConfigWarnings(state: AuthConfigState): string[] {
  const warnings: string[] = [];
  if (state.googleClientId && !state.googleSecret) warnings.push('[google] GOOGLE_CLIENT_ID definido sin secreto (GOOGLE_CLIENT_SECRET o Infisical): el acceso con Google queda desactivado');
  if (!state.googleClientId && state.googleSecret) warnings.push('[google] hay secreto de Google pero falta GOOGLE_CLIENT_ID: el acceso con Google queda desactivado');
  if (state.production && !state.smtpHost) warnings.push('[correo] SMTP_HOST sin definir: no se enviarán confirmaciones de cuenta ni enlaces de recuperación');
  if (state.production && state.smtpHost && !state.smtpPassword) warnings.push('[correo] SMTP sin contraseña (SMTP_PASSWORD o Infisical): el envío fallará');
  return warnings;
}

export function logAuthConfigWarnings(): void {
  authConfigWarnings({
    production: config.NODE_ENV === 'production',
    googleClientId: Boolean(config.GOOGLE_CLIENT_ID),
    googleSecret: Boolean(config.GOOGLE_CLIENT_SECRET || infisicalSecret(config.INFISICAL_SECRET_GOOGLE_CLIENT_SECRET)),
    smtpHost: Boolean(config.SMTP_HOST),
    smtpPassword: Boolean(config.SMTP_PASSWORD || infisicalSmtpPassword()),
  }).forEach((warning) => console.warn(warning));
}
