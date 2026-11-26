import { Algorithm, hash, verify } from '@node-rs/argon2';

const ARGON2ID = { algorithm: Algorithm.Argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const hashPassword = (password: string): Promise<string> => hash(password, ARGON2ID);

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/** Hash de relleno: verificar contra él cuando el usuario no existe iguala el tiempo de respuesta y evita enumerar correos. */
let decoyHash: Promise<string> | null = null;
export const verifyAgainstDecoy = async (password: string): Promise<void> => {
  decoyHash ??= hashPassword('contraseña-de-relleno-no-valida');
  await verifyPassword(await decoyHash, password);
};

/** Política de contraseñas: longitud, no ser el correo ni un solo carácter repetido. Devuelve el motivo o `null` si es válida. */
export function passwordProblem(password: string, email: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`;
  if (password.length > PASSWORD_MAX_LENGTH) return `La contraseña no puede superar ${PASSWORD_MAX_LENGTH} caracteres`;
  if (password.toLowerCase() === email.toLowerCase()) return 'La contraseña no puede ser tu correo';
  if (new Set(password).size < 4) return 'La contraseña es demasiado repetitiva';
  return null;
}
