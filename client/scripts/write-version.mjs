import { readFileSync, writeFileSync } from 'node:fs';

// Versión visible de la app: `version` de package.json + sello de compilación (la hora la formatea el cliente en UTC como mmyyddhhmm).
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const builtAt = new Date().toISOString();
writeFileSync(new URL('../public/version.json', import.meta.url), `${JSON.stringify({ version, builtAt }, null, 2)}\n`);
console.log(`version.json escrito (v${version}, ${builtAt})`);
