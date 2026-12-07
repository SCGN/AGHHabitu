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
