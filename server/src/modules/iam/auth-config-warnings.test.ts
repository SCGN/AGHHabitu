import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { authConfigWarnings, type AuthConfigState } from './auth-config-warnings';

const complete: AuthConfigState = { production: true, googleClientId: true, googleSecret: true, smtpHost: true, smtpPassword: true };
const only = (state: AuthConfigState, fragment: string) => {
  const warnings = authConfigWarnings(state);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0]!, new RegExp(fragment));
};

describe('authConfigWarnings', () => {
  test('sin avisos con Google y correo completos', () => {
    assert.deepEqual(authConfigWarnings(complete), []);
  });

  test('avisa si hay ID de Google sin secreto, y al revés', () => {
    only({ ...complete, googleSecret: false }, 'sin secreto');
    only({ ...complete, googleClientId: false }, 'falta GOOGLE_CLIENT_ID');
  });

  test('en producción avisa si falta SMTP o su contraseña', () => {
    only({ ...complete, smtpHost: false, smtpPassword: false }, 'SMTP_HOST');
    only({ ...complete, smtpPassword: false }, 'sin contraseña');
  });

  test('fuera de producción no avisa por el correo', () => {
    assert.deepEqual(authConfigWarnings({ ...complete, production: false, smtpHost: false }), []);
  });
});
