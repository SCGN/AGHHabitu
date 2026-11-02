import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { ApiManualService } from './modules/api-manual/api-manual.service';
import { Harness, ORG, bootstrap } from './test/harness';

const URL = `/api/v1/organizations/${ORG.slug}/api-manual`;

describe('Manual de la API: solo el propietario de la organización', () => {
  let h: Harness;
  const get = (who: { userId: string; role?: string; caps?: string[] } | null) =>
    h.app.inject({ method: 'GET', url: URL, headers: who ? h.auth(who) : {} });

  before(async () => {
    h = await bootstrap();
  });
  after(async () => {
    await h.stop();
  });

  test('403 OWNER_REQUIRED a admin, miembro y viewer; 401 sin token; 200 al owner', async () => {
    assert.equal((await get(null)).statusCode, 401);
    for (const who of [
      { userId: 'u-admin', role: 'admin' },
      { userId: 'u-member', role: 'member' },
      { userId: 'u-viewer', role: 'member', caps: ['growth.view'] },
    ]) {
      const res = await get(who);
      assert.equal(res.statusCode, 403, who.userId);
      assert.equal(res.json().error.code, 'OWNER_REQUIRED', who.userId);
      assert.doesNotMatch(res.body, /sections|endpoints/, 'no se sirve contenido a quien no es owner');
    }

    const res = await get({ userId: 'u-owner', role: 'owner' });
    assert.equal(res.statusCode, 200, res.body);
    const manual = res.json().data;
    assert.ok(manual.sections.length >= 6);
    assert.ok(manual.errors.length > 0 && manual.glossary.length > 0);
  });

  test('el manual deriva la capacidad de cada ruta de la política real y no contiene secretos', async () => {
    const { data } = (await get({ userId: 'u-owner', role: 'owner' })).json();
    const find = (method: string, suffix: string) => data.endpoints.find((e: { method: string; path: string }) => e.method === method && e.path.endsWith(suffix));
    assert.equal(find('POST', '/goals').capability, 'goal.manage');
    assert.equal(find('GET', '/goals').capability, 'growth.view');
    assert.equal(find('PUT', '/rank-config').capability, 'xp.configure');
    assert.match(find('POST', '/habits').curl, /Authorization: Bearer \$TOKEN/);
    assert.doesNotMatch(JSON.stringify(data), /GRADUALHQ_APP_SECRET\s*=|BEGIN (RSA )?PRIVATE KEY|eyJ[A-Za-z0-9_-]{20,}\./);
  });

  test('guarda: toda ruta registrada está documentada y toda ruta documentada existe', () => {
    const registered = new Set(h.app.registeredRoutes.map((r) => `${r.method} ${r.url}`));
    const documented = new Set(ApiManualService.documentedRoutes().map((r) => `${r.method} ${r.path}`));
    const missing = [...registered].filter((r) => !documented.has(r));
    const phantom = [...documented].filter((r) => !registered.has(r));
    assert.deepEqual(missing, [], `Rutas sin documentar en api-manual.content.ts: ${missing.join(', ')}`);
    assert.deepEqual(phantom, [], `Rutas documentadas que no existen: ${phantom.join(', ')}`);
  });
});
