import { randomBytes } from 'node:crypto';
import type { Db as Database } from '../../shared/prisma';
import { BadRequestError, ConflictError, UnauthorizedError } from '../../platform/errors';
import { assertNotLocked, recordFailure, reauthenticate as confirmPassword } from './reauth';
import { sha256Hex } from './tokens';
import { base32Decode, createSecretBox, matchingStep, newTotpSecret, otpauthUrl } from './totp';

type Db = Pick<Database, 'iamUser' | 'iamUserMfa' | 'iamMfaRecoveryCode' | 'iamEvent' | '$transaction'>;

const RECOVERY_CODE_COUNT = 10;
const ISSUER = 'AGHHabitu';

export interface MfaDeps {
  prisma: Db;
  /** Frase con la que se cifran los secretos TOTP en reposo. */
  encryptionKey: string;
  now?: () => Date;
}

const normalizeRecovery = (code: string) => code.toLowerCase().replace(/[\s-]/g, '');
const newRecoveryCode = () => {
  const hex = randomBytes(5).toString('hex');
  return `${hex.slice(0, 5)}-${hex.slice(5)}`;
};

/** Verificación en dos pasos: TOTP opcional por usuario, con códigos de recuperación de un solo uso. */
export function createMfaService(deps: MfaDeps) {
  const { prisma } = deps;
  const now = deps.now ?? (() => new Date());
  const box = createSecretBox(deps.encryptionKey);
  const audit = (type: string, userId: string) => prisma.iamEvent.create({ data: { UserId: userId, EventType: type } });

  async function reauthenticate(userId: string, password: string): Promise<void> {
    await confirmPassword(prisma, userId, password, now());
  }

  /** Segundo factor fuera del login: mismo tope de fallos por usuario que `completeMfaLogin`. */
  async function checkWithLockout(userId: string, code: string): Promise<boolean> {
    await assertNotLocked(prisma, userId, 'mfa_failed', now());
    if (await checkSecondFactor(userId, code)) return true;
    await recordFailure(prisma, userId, 'mfa_failed', now());
    return false;
  }

  /** Acepta un código TOTP (una sola vez por paso, aunque dos peticiones lleguen a la vez) o un código de recuperación. */
  async function checkSecondFactor(userId: string, code: string): Promise<boolean> {
    const mfa = await prisma.iamUserMfa.findUnique({ where: { UserId: userId } });
    if (!mfa?.EnabledAt) return false;
    const step = matchingStep(base32Decode(box.open(mfa.SecretEnc)), code.trim(), now().getTime());
    if (step !== null) {
      const { count } = await prisma.iamUserMfa.updateMany({
        where: { UserId: userId, OR: [{ LastUsedStep: null }, { LastUsedStep: { lt: BigInt(step) } }] },
        data: { LastUsedStep: BigInt(step) },
      });
      return count === 1;
    }
    const { count } = await prisma.iamMfaRecoveryCode.updateMany({
      where: { UserId: userId, CodeHash: sha256Hex(normalizeRecovery(code)), UsedAt: null },
      data: { UsedAt: now() },
    });
    return count === 1;
  }

  async function issueRecoveryCodes(userId: string): Promise<string[]> {
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
    await prisma.$transaction(async (tx) => {
      await tx.iamMfaRecoveryCode.deleteMany({ where: { UserId: userId } });
      await tx.iamMfaRecoveryCode.createMany({ data: codes.map((code) => ({ UserId: userId, CodeHash: sha256Hex(normalizeRecovery(code)) })) });
    });
    return codes;
  }

  return {
    async isEnabled(userId: string): Promise<boolean> {
      return (await prisma.iamUserMfa.findUnique({ where: { UserId: userId } }))?.EnabledAt != null;
    },

    async status(userId: string): Promise<{ enabled: boolean; recoveryCodesLeft: number }> {
      const [enabled, left] = await Promise.all([this.isEnabled(userId), prisma.iamMfaRecoveryCode.count({ where: { UserId: userId, UsedAt: null } })]);
      return { enabled, recoveryCodesLeft: enabled ? left : 0 };
    },

    /** Genera un secreto pendiente (no cuenta hasta confirmarlo con un código). Repetirlo sustituye al pendiente anterior. */
    async beginSetup(userId: string, password: string): Promise<{ secret: string; otpauthUrl: string }> {
      await reauthenticate(userId, password);
      if (await this.isEnabled(userId)) throw new ConflictError('La verificación en dos pasos ya está activa', 'MFA_ALREADY_ENABLED');
      const user = await prisma.iamUser.findUniqueOrThrow({ where: { Id: userId } });
      const secret = newTotpSecret();
      await prisma.iamUserMfa.upsert({
        where: { UserId: userId },
        create: { UserId: userId, SecretEnc: box.seal(secret) },
        update: { SecretEnc: box.seal(secret), EnabledAt: null, LastUsedStep: null },
      });
      return { secret, otpauthUrl: otpauthUrl(secret, user.Email, ISSUER) };
    },

    /** Activa la verificación tras comprobar un código y devuelve los códigos de recuperación (única vez que se muestran). */
    async enable(userId: string, code: string): Promise<{ recoveryCodes: string[] }> {
      await assertNotLocked(prisma, userId, 'mfa_failed', now());
      const mfa = await prisma.iamUserMfa.findUnique({ where: { UserId: userId } });
      if (!mfa || mfa.EnabledAt) throw new BadRequestError('No hay una configuración pendiente', 'MFA_NOT_PENDING');
      const step = matchingStep(base32Decode(box.open(mfa.SecretEnc)), code.trim(), now().getTime());
      if (step === null) {
        await recordFailure(prisma, userId, 'mfa_failed', now());
        throw new BadRequestError('El código no es correcto', 'MFA_CODE_INVALID');
      }
      await prisma.iamUserMfa.update({ where: { UserId: userId }, data: { EnabledAt: now(), LastUsedStep: BigInt(step) } });
      await audit('mfa_enabled', userId);
      return { recoveryCodes: await issueRecoveryCodes(userId) };
    },

    async disable(userId: string, password: string, code: string): Promise<void> {
      await reauthenticate(userId, password);
      if (!(await checkWithLockout(userId, code))) throw new UnauthorizedError('El código no es correcto', 'MFA_CODE_INVALID');
      await prisma.$transaction([prisma.iamMfaRecoveryCode.deleteMany({ where: { UserId: userId } }), prisma.iamUserMfa.deleteMany({ where: { UserId: userId } })]);
      await audit('mfa_disabled', userId);
    },

    async regenerateRecoveryCodes(userId: string, password: string, code: string): Promise<string[]> {
      await reauthenticate(userId, password);
      if (!(await checkWithLockout(userId, code))) throw new UnauthorizedError('El código no es correcto', 'MFA_CODE_INVALID');
      await audit('mfa_recovery_regenerated', userId);
      return issueRecoveryCodes(userId);
    },

    verifySecondFactor: checkSecondFactor,
  };
}

export type MfaService = ReturnType<typeof createMfaService>;
