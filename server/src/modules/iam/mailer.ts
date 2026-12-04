export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Salida de correo: SMTP en producción, registro en consola en desarrollo y captura en los tests. */
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/**
 * Sin SMTP configurado el correo no sale. Fuera de desarrollo se registra solo el asunto: el cuerpo lleva enlaces de un solo uso.
 * En desarrollo se muestra entero para poder completar el alta y la recuperación sin servidor de correo.
 */
export const consoleMailer: Mailer = {
  async send(mail) {
    const body = process.env['NODE_ENV'] === 'development' ? `
${mail.text}` : '';
    console.warn(`[correo] sin SMTP configurado: no se envía «${mail.subject}» a ${mail.to}${body}`);
  },
};

export function createMemoryMailer(): Mailer & { sent: Mail[] } {
  const sent: Mail[] = [];
  return {
    sent,
    async send(mail) {
      sent.push(mail);
    },
  };
}

/** Gmail ignora los puntos y el sufijo `+alias`: la prueba de una cuenta no puede reiniciarse creando variantes del mismo buzón. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function trialKey(email: string): string {
  const [local = '', domain = ''] = normalizeEmail(email).split('@');
  if (domain !== 'gmail.com' && domain !== 'googlemail.com') return normalizeEmail(email);
  return `${local.split('+')[0]!.replaceAll('.', '')}@gmail.com`;
}
