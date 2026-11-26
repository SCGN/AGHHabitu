import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, importPKCS8, type JWK, type JWTVerifyGetKey, type KeyLike } from 'jose';

export const sha256Hex = (value: string): string => createHash('sha256').update(value).digest('hex');

/** Token opaco de un solo uso o de sesión: 256 bits aleatorios. En la base de datos solo se guarda su hash. */
export const newOpaqueToken = (): string => randomBytes(32).toString('base64url');

export interface AccessTokenClaims {
  sub: string;
  email: string;
  name?: string;
  org?: string;
  orgSlug?: string;
  role?: string;
  caps?: string[];
}

export interface AccessTokenSigner {
  readonly issuer: string;
  /** Claves públicas para verificar los tokens emitidos: se usa tanto en memoria como publicadas en el JWKS. */
  readonly keys: JWTVerifyGetKey;
  jwks(): { keys: JWK[] };
  sign(claims: AccessTokenClaims, ttlSeconds: number): Promise<string>;
}

const ALGORITHM = 'RS256';

/** Firmante RS256. Sin clave PEM configurada genera una efímera (los tokens de acceso caducan al reiniciar; el refresh no depende de ella). */
export async function createAccessTokenSigner(options: { issuer: string; audience: string; privateKeyPem?: string }): Promise<AccessTokenSigner> {
  let privateKey: KeyLike | Uint8Array;
  let publicJwk: JWK;
  if (options.privateKeyPem) {
    privateKey = await importPKCS8(options.privateKeyPem, ALGORITHM, { extractable: true });
    const { createPublicKey } = await import('node:crypto');
    publicJwk = await exportJWK(createPublicKey(options.privateKeyPem));
  } else {
    const pair = await generateKeyPair(ALGORITHM, { extractable: true });
    privateKey = pair.privateKey;
    publicJwk = await exportJWK(pair.publicKey);
  }
  publicJwk.alg = ALGORITHM;
  publicJwk.use = 'sig';
  publicJwk.kid = sha256Hex(JSON.stringify({ e: publicJwk.e, n: publicJwk.n })).slice(0, 16);
  const jwks = { keys: [publicJwk] };

  return {
    issuer: options.issuer,
    keys: createLocalJWKSet(jwks),
    jwks: () => jwks,
    sign: (claims, ttlSeconds) =>
      new SignJWT({ ...claims })
        .setProtectedHeader({ alg: ALGORITHM, kid: publicJwk.kid })
        .setIssuer(options.issuer)
        .setAudience(options.audience)
        .setSubject(claims.sub)
        .setIssuedAt()
        .setExpirationTime(`${ttlSeconds}s`)
        .sign(privateKey),
  };
}
