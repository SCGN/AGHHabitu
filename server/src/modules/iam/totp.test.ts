import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { base32Decode, base32Encode, createSecretBox, matchingStep, newTotpSecret, otpauthUrl, totpCode } from './totp';

/** Vectores de prueba del apéndice B de la RFC 6238 (HMAC-SHA1, secreto ASCII de 20 bytes, 8 dígitos). */
const RFC_SECRET = Buffer.from('12345678901234567890');
const RFC_VECTORS: [number, string][] = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
];

describe('TOTP (RFC 6238)', () => {
  for (const [seconds, expected] of RFC_VECTORS) {
    test(`vector oficial T=${seconds}`, () => {
      assert.equal(totpCode(RFC_SECRET, Math.floor(seconds / 30), 8), expected);
    });
  }

  test('con 6 dígitos son los 6 últimos del vector de 8', () => {
    assert.equal(totpCode(RFC_SECRET, 1, 6), '287082');
  });

  test('Base32 (RFC 4648): ida y vuelta y vector conocido', () => {
    assert.equal(base32Encode(RFC_SECRET), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    assert.deepEqual(base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'), RFC_SECRET);
    const secret = newTotpSecret();
    assert.match(secret, /^[A-Z2-7]{32}$/);
    assert.equal(base32Encode(base32Decode(secret)), secret);
    assert.throws(() => base32Decode('contraseña1'), /Base32/);
  });

  test('matchingStep tolera un paso de desfase en cada sentido y no más', () => {
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 30_000);
    for (const delta of [-1, 0, 1]) assert.equal(matchingStep(RFC_SECRET, totpCode(RFC_SECRET, step + delta), now), step + delta);
    for (const delta of [-2, 2]) assert.equal(matchingStep(RFC_SECRET, totpCode(RFC_SECRET, step + delta), now), null);
  });

  test('matchingStep rechaza formatos que no son seis dígitos', () => {
    for (const code of ['', '12345', '1234567', 'abcdef', '12 456', '１２３４５６']) assert.equal(matchingStep(RFC_SECRET, code, Date.now()), null);
  });

  test('la URL otpauth lleva emisor, cuenta codificada y parámetros', () => {
    const url = otpauthUrl('ABC234', 'ana+x@example.com', 'AGHHabitu');
    assert.equal(url, 'otpauth://totp/AGHHabitu:ana%2Bx%40example.com?secret=ABC234&issuer=AGHHabitu&algorithm=SHA1&digits=6&period=30');
  });

  test('el cifrado del secreto: ida y vuelta, aleatorio por mensaje y detecta manipulación o clave distinta', () => {
    const box = createSecretBox('frase-uno');
    const sealed = box.seal('JBSWY3DPEHPK3PXP');
    assert.equal(box.open(sealed), 'JBSWY3DPEHPK3PXP');
    assert.notEqual(box.seal('JBSWY3DPEHPK3PXP'), sealed);
    assert.ok(!sealed.includes('JBSWY3DPEHPK3PXP'));
    const tampered = sealed.slice(0, -2) + (sealed.endsWith('AA') ? 'BB' : 'AA');
    assert.throws(() => box.open(tampered));
    assert.throws(() => createSecretBox('frase-dos').open(sealed));
    assert.throws(() => box.open('v2.a.b.c'), /formato/);
  });
});
