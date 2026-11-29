import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { API_URL, HOST_ORIGIN, APP_KEY = 'gradualhq-habitu' } = process.env;
if (!API_URL) throw new Error('API_URL es obligatoria (p. ej. https://agh-habitu-api.onrender.com/api/v1)');

const { FAILOVER_APP } = process.env;
// FAILOVER_APP (opcional): clave de la app en AGHFailover; con ella el cliente envía X-Failover-App y usa Discovery para /auth.
const config = { apiUrl: API_URL, appKey: APP_KEY, hostOrigin: HOST_ORIGIN ?? '', ...(FAILOVER_APP ? { failoverApp: FAILOVER_APP } : {}) };
writeFileSync(join('dist', 'agh-habitu', 'browser', 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
