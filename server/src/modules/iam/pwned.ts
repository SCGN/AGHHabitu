import { createHash } from 'node:crypto';

const RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const TIMEOUT_MS = 2000;

/**
 * ¿Aparece la contraseña en filtraciones conocidas? Consulta Have I Been Pwned con k-anonimato: solo salen los 5 primeros
 * caracteres del SHA-1, nunca la contraseña. Si el servicio no responde se deja pasar (no se bloquea el registro por una caída ajena).
 */
export async function isPwnedPassword(password: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const response = await fetchImpl(`${RANGE_URL}${prefix}`, { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return false;
    for (const line of (await response.text()).split('\n')) {
      const [candidate, count] = line.trim().split(':');
      // Con `Add-Padding` el servicio mezcla entradas falsas con recuento 0: no cuentan.
      if (candidate === suffix && Number(count) > 0) return true;
    }
    return false;
  } catch {
    return false;
  }
}
