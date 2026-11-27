import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { API_URL, HOST_ORIGIN, APP_KEY = 'gradualhq-habitu' } = process.env;
if (!API_URL) throw new Error('API_URL es obligatoria (p. ej. https://agh-habitu-api.onrender.com/api/v1)');

const config = { apiUrl: API_URL, appKey: APP_KEY, hostOrigin: HOST_ORIGIN ?? '' };
writeFileSync(join('dist', 'agh-habitu', 'browser', 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
