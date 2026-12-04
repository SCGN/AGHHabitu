import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { consoleMailer } from './mailer';

const original = process.env['NODE_ENV'];
afterEach(() => {
  process.env['NODE_ENV'] = original;
  mock.restoreAll();
});

const mail = { to: 'ana@example.com', subject: 'Confirma tu correo', text: 'Confirma tu cuenta: http://localhost:4201/verify-email?token=secreto' };

async function logged(env: string): Promise<string> {
  process.env['NODE_ENV'] = env;
  const warn = mock.method(console, 'warn', () => undefined);
  await consoleMailer.send(mail);
  return String(warn.mock.calls[0]!.arguments[0]);
}

test('en desarrollo sin SMTP el enlace de un solo uso se muestra en consola para poder completar el alta', async () => {
  assert.match(await logged('development'), /verify-email\?token=secreto/);
});

test('fuera de desarrollo solo se registra el asunto y el destinatario, nunca el enlace', async () => {
  const line = await logged('production');
  assert.match(line, /Confirma tu correo/);
  assert.doesNotMatch(line, /secreto/);
});
