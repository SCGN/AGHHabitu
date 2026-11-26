// Genera el cliente de Prisma solo si el esquema ha cambiado desde la última generación.
// En Windows, regenerar con el servidor en marcha falla (EPERM: la DLL del motor está en uso); así solo se intenta cuando hace falta.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const schema = path.join(root, 'prisma', 'schema.prisma');
const clientDir = path.join(root, 'node_modules', '.prisma', 'client');
const stamp = path.join(clientDir, '.schema-hash');

const hash = createHash('sha256').update(readFileSync(schema)).digest('hex');
const upToDate = existsSync(path.join(clientDir, 'index.js')) && existsSync(stamp) && readFileSync(stamp, 'utf8') === hash;
if (upToDate) {
  console.log('[prisma] cliente al día: no se regenera');
  process.exit(0);
}

const result = spawnSync('npx', ['prisma', 'generate'], { cwd: root, stdio: 'inherit', shell: true });
if (result.status === 0) {
  writeFileSync(stamp, hash);
  process.exit(0);
}
console.error('[prisma] no se pudo regenerar el cliente (¿hay un servidor en marcha usando el motor?). Páralo y ejecuta `npm run prisma:generate`.');
process.exit(1);
