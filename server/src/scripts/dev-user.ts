import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { config } from '../config';
import { createIamService } from '../modules/iam/iam.service';
import { createMemoryMailer } from '../modules/iam/mailer';
import { hashPassword } from '../modules/iam/password';
import { createAccessTokenSigner } from '../modules/iam/tokens';
import { prisma } from '../shared/prisma';

/**
 * Crea (o repone) un usuario de desarrollo ya confirmado, con contraseña aleatoria, solo en una base de desarrollo.
 *   npx tsx src/scripts/dev-user.ts <correo> <fichero-donde-guardar-la-contraseña>
 * La contraseña se escribe en el fichero indicado; por pantalla solo salen sus 4 primeros caracteres.
 */
async function main(): Promise<void> {
  const [email, outFile] = process.argv.slice(2);
  if (!email || !outFile) throw new Error('Uso: dev-user.ts <correo> <fichero>');
  const database = new URL(config.DATABASE_URL).pathname.slice(1);
  if (config.NODE_ENV === 'production' || !database.endsWith('_dev')) throw new Error(`Solo en bases de desarrollo (*_dev); la conectada es «${database}»`);

  const password = randomBytes(12).toString('base64url');
  const mailer = createMemoryMailer();
  const iam = createIamService({ prisma, signer: await createAccessTokenSigner({ issuer: 'dev', audience: 'dev' }), mailer, appUrl: config.IAM_APP_URL });
  const existing = await prisma.iamUser.findUnique({ where: { EmailNormalized: email.trim().toLowerCase() } });
  if (existing) {
    await prisma.iamUser.update({
      where: { Id: existing.Id },
      data: { PasswordHash: await hashPassword(password), Status: 'active', DeletedAt: null, EmailVerifiedAt: existing.EmailVerifiedAt ?? new Date() },
    });
    console.log('Usuario existente: contraseña repuesta y cuenta activada.');
  } else {
    await iam.register({ email, password, displayName: 'Usuario de pruebas', termsVersion: '1' });
    const token = new URL(/https?:\/\/\S+/.exec(mailer.sent.at(-1)!.text)![0]).searchParams.get('token')!;
    await iam.verifyEmail(token);
    console.log('Usuario creado y confirmado.');
  }
  writeFileSync(outFile, `correo: ${email}\ncontraseña: ${password}\n`);
  console.log(`Contraseña (4 primeros caracteres): ${password.slice(0, 4)}… — completa en ${outFile}`);
}

main()
  .catch((error: unknown) => {
    console.error('Error:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
