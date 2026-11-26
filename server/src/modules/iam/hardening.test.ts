import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import nodemailer, { type Transporter } from 'nodemailer';
import { isPwnedPassword } from './pwned';
import { createSmtpMailer } from './smtp-mailer';

/** SHA-1 de «password»: 5BAA6 + 1E4C9B93F3F0682250B6CF8331B7EE68FD8. */
const PWNED_RANGE = '0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:3861493\r\n011053FD0102E94D6AE2F8B83D76FAF94F6:0\r\n';

describe('contraseñas filtradas (HIBP con k-anonimato)', () => {
  const fakeFetch = (body: string, status = 200, calls: string[] = []) =>
    (async (url: string, init?: RequestInit) => {
      calls.push(`${url}|${(init?.headers as Record<string, string>)?.['Add-Padding']}`);
      return new Response(body, { status });
    }) as unknown as typeof fetch;

  test('detecta una contraseña filtrada y solo envía los 5 primeros caracteres del hash', async () => {
    const calls: string[] = [];
    assert.equal(await isPwnedPassword('password', fakeFetch(PWNED_RANGE, 200, calls)), true);
    assert.deepEqual(calls, ['https://api.pwnedpasswords.com/range/5BAA6|true']);
    assert.equal(new URL(calls[0]!.split('|')[0]!).pathname, '/range/5BAA6', 'solo el prefijo en la ruta');
    assert.equal(calls[0]!.includes('1E4C9B93'), false, 'el resto del hash no sale');
  });

  test('una contraseña ausente del rango no está filtrada', async () => {
    assert.equal(await isPwnedPassword('una-contraseña-larga-y-nueva-9271', fakeFetch(PWNED_RANGE)), false);
  });

  test('las entradas de relleno (recuento 0) no cuentan', async () => {
    assert.equal(await isPwnedPassword('password', fakeFetch('1E4C9B93F3F0682250B6CF8331B7EE68FD8:0\r\n')), false);
  });

  test('si el servicio falla, responde mal o no contesta a tiempo se deja pasar (fail-open)', async () => {
    assert.equal(await isPwnedPassword('password', fakeFetch('error', 503)), false);
    const down = (async () => {
      throw new Error('sin red');
    }) as unknown as typeof fetch;
    assert.equal(await isPwnedPassword('password', down), false);
  });
});

describe('correo SMTP', () => {
  test('envía con el remitente configurado, el destinatario, el asunto y el texto', async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const sent: { from: string; to: string; subject: string; text: string }[] = [];
    const original = transport.sendMail.bind(transport);
    transport.sendMail = (async (message: never) => {
      const info = await original(message);
      sent.push(JSON.parse(String((info as { message: string }).message)));
      return info;
    }) as typeof transport.sendMail;

    const mailer = createSmtpMailer({ host: 'smtp.test', port: 587, secure: false, from: 'AGHHabitu <no-reply@docs.test>', transport });
    await mailer.send({ to: 'ana@example.com', subject: 'Confirma tu correo', text: 'Hola: https://docs.test/verify-email?token=abc' });

    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.subject, 'Confirma tu correo');
    assert.deepEqual(sent[0]!.to, [{ address: 'ana@example.com', name: '' }]);
    assert.equal(sent[0]!.text, 'Hola: https://docs.test/verify-email?token=abc');
    assert.deepEqual(sent[0]!.from, { address: 'no-reply@docs.test', name: 'AGHHabitu' });
  });

  test('un fallo del transporte llega al llamante', async () => {
    const transport = { sendMail: async () => Promise.reject(new Error('SMTP caído')) } as unknown as Transporter;
    const mailer = createSmtpMailer({ host: 'x', port: 25, secure: false, from: 'a@b.co', transport });
    await assert.rejects(() => mailer.send({ to: 'a@b.co', subject: 's', text: 't' }), /SMTP caído/);
  });
});
