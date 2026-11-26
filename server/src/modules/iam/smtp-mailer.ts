import nodemailer, { type Transporter } from 'nodemailer';
import type { Mail, Mailer } from './mailer';

export interface SmtpOptions {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  /** Obtiene la contraseña al primer envío (p. ej. desde Infisical); se guarda en memoria. */
  resolvePassword?: () => Promise<string>;
  from: string;
  /** Transporte ya construido (tests: `jsonTransport`). */
  transport?: Transporter;
}

/** Salida real de correo por SMTP. Un fallo de envío no se traga: el llamante decide, pero el registro nunca revela el motivo al usuario. */
export function createSmtpMailer(options: SmtpOptions): Mailer {
  let transport = options.transport;
  async function transporter(): Promise<Transporter> {
    if (transport) return transport;
    const pass = options.pass ?? (await options.resolvePassword?.())?.replace(/\s+/g, '');
    transport = nodemailer.createTransport({
      host: options.host,
      port: options.port,
      secure: options.secure,
      auth: options.user ? { user: options.user, pass } : undefined,
    });
    return transport;
  }
  return {
    async send(mail: Mail): Promise<void> {
      await (await transporter()).sendMail({ from: options.from, to: mail.to, subject: mail.subject, text: mail.text });
    },
  };
}
