import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import nodemailer from 'nodemailer';
import { fetchInfisicalSecret } from './infisical';
import { createSmtpMailer } from './smtp-mailer';

const options = { apiUrl: 'https://infisical.test/', clientId: 'id-de-prueba', clientSecret: 'secreto-de-prueba', projectId: 'proyecto-1', environment: 'prod', secretPath: '/', secretName: 'SMTP_PASSWORD' }; // secret-guard: allow

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('Infisical: contraseña SMTP', () => {
  test('inicia sesión con Universal Auth y lee el secreto del proyecto y entorno indicados', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return url.includes('universal-auth') ? json({ accessToken: 'tok' }) : json({ secret: { secretValue: 'abcd efgh ijkl mnop' } });
    }) as unknown as typeof fetch;
    assert.equal(await fetchInfisicalSecret({ ...options, fetchImpl: fakeFetch }), 'abcd efgh ijkl mnop');
    assert.equal(calls[0]!.url, 'https://infisical.test/api/v1/auth/universal-auth/login');
    assert.deepEqual(JSON.parse(String(calls[0]!.init!.body)), { clientId: 'id-de-prueba', clientSecret: 'secreto-de-prueba' });
    const secretUrl = new URL(calls[1]!.url);
    assert.equal(secretUrl.pathname, '/api/v3/secrets/raw/SMTP_PASSWORD');
    assert.equal(secretUrl.searchParams.get('workspaceId'), 'proyecto-1');
    assert.equal(secretUrl.searchParams.get('environment'), 'prod');
    assert.equal((calls[1]!.init!.headers as Record<string, string>).authorization, 'Bearer tok');
  });

  test('un fallo de autenticación o un secreto vacío dan error sin revelar valores', async () => {
    const denied = (async () => json({}, 401)) as unknown as typeof fetch;
    await assert.rejects(() => fetchInfisicalSecret({ ...options, fetchImpl: denied }), /401/);
    const empty = (async (url: string) => (url.includes('universal-auth') ? json({ accessToken: 't' }) : json({ secret: {} }))) as unknown as typeof fetch;
    await assert.rejects(() => fetchInfisicalSecret({ ...options, fetchImpl: empty }), (e: Error) => e.message.includes('SMTP_PASSWORD') && !e.message.includes('secreto-de-prueba'));
  });

  test('el correo pide la contraseña una sola vez, al primer envío, y le quita los espacios de la contraseña de aplicación', async () => {
    let asked = 0;
    const created: { auth?: { pass?: string } }[] = [];
    const original = nodemailer.createTransport;
    (nodemailer as { createTransport: unknown }).createTransport = ((opts: { auth?: { pass?: string } }) => {
      created.push(opts);
      return original({ jsonTransport: true });
    }) as typeof nodemailer.createTransport;
    try {
      const mailer = createSmtpMailer({ host: 'smtp.test', port: 587, secure: false, user: 'a@b.co', from: 'a@b.co', resolvePassword: async () => (asked++, 'abcd efgh ijkl mnop') });
      assert.equal(asked, 0, 'no se pide al crear el servicio');
      await mailer.send({ to: 'x@y.co', subject: 's', text: 't' });
      await mailer.send({ to: 'x@y.co', subject: 's', text: 't' });
      assert.equal(asked, 1);
      assert.equal(created[0]!.auth!.pass, 'abcdefghijklmnop');
    } finally {
      (nodemailer as { createTransport: unknown }).createTransport = original;
    }
  });
});
