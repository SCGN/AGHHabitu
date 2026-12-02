import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Sin variables de entorno: la API se consume a través del proxy de AGHFailover (X-Failover-App) y la sesión va directa al backend activo.
const config = {
  apiUrl: 'https://aghfailoverbackend-18.scgn.synology.me/api/v1',
  appKey: 'gradualhq-habitu',
  hostOrigin: 'https://gradualhq.onrender.com',
  failoverApp: 'gradualhq-habitu',
  failoverDiscovery: ['https://aghfailover27back.onrender.com', 'https://aghfailoverbackend-18.scgn.synology.me'],
  failoverEmergency: ['https://agh-habitu-api.onrender.com'],
};
writeFileSync(join('dist', 'agh-habitu', 'browser', 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
console.log(`config.json escrito (apiUrl=${config.apiUrl}, failoverApp=${config.failoverApp})`);
