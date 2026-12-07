import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { buildRawMessage, createGmailApiMailer } from './gmail-mailer';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const options = { clientId: 'id', clientSecret: 'secreto', refreshToken: 'refresco', from: 'GradualHQ <yo@gmail.com>' };
const decodeRaw = (init: RequestInit) => Buffer.from((JSON.parse(String(init.body)) as { raw: string }).raw, 'base64url').toString('utf8');

describe('correo por la API de Gmail', () => {
  test('renueva el acceso, envía el mensaje y reutiliza el token mientras no caduque', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return url.includes('oauth2') ? json({ access_token: 'acceso', expires_in: 3600 }) : json({ id: '1' });
    }) as unknown as typeof fetch;
    const mailer = createGmailApiMailer({ ...options, fetchImpl, now: () => 0 });
    await mailer.send({ to: 'ana@example.com', subject: 'Recuperar contraseña', text: 'Enlace: https://x.test/?token=abc' });
    await mailer.send({ to: 'ana@example.com', subject: 'Otro', text: 'Hola' });
    assert.equal(calls.filter((call) => call.url.includes('oauth2')).length, 1);
    const sends = calls.filter((call) => call.url.includes('gmail.googleapis'));
    assert.equal(sends.length, 2);
    assert.equal((sends[0]!.init.headers as Record<string, string>).authorization, 'Bearer acceso');
    const message = decodeRaw(sends[0]!.init);
    assert.match(message, /To: ana@example\.com/);
    assert.match(message, /From: GradualHQ <yo@gmail\.com>/);
    assert.match(Buffer.from(message.split('\r\n\r\n')[1]!.replace(/\r\n/g, ''), 'base64').toString('utf8'), /token=abc/);
  });

  test('codifica los asuntos con tildes y no admite saltos de línea en las cabeceras', () => {
    const raw = buildRawMessage('Ñandú <yo@gmail.com>', { to: 'a@example.com\r\nBcc: x@example.com', subject: 'Confirmación\r\nBcc: y@example.com', text: 'x' });
    assert.match(raw, /Subject: =\?UTF-8\?B\?/);
    assert.match(raw, /From: =\?UTF-8\?B\?.*\?= <yo@gmail\.com>/);
    assert.doesNotMatch(raw, /\r\nBcc:/i);
  });

  test('un fallo no revela la respuesta de Google', async () => {
    const fetchImpl = (async (url: string) => (url.includes('oauth2') ? json({ error: 'invalid_grant', detalle: 'cuenta-privada' }, 400) : json({}))) as unknown as typeof fetch;
    const mailer = createGmailApiMailer({ ...options, fetchImpl });
    await assert.rejects(mailer.send({ to: 'a@example.com', subject: 's', text: 't' }), (error: Error) => /HTTP 400/.test(error.message) && !/cuenta-privada|secreto|refresco/.test(error.message));
  });
});
