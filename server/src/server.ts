import { loadInfisicalSecrets } from './shared/secrets/infisical-secrets';

// Los secretos de Infisical deben estar en el entorno antes de que se valide la configuración (al importar `start`).
void loadInfisicalSecrets()
  .then(() => import('./start.js'))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
