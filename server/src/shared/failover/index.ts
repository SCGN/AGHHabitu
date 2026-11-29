import { config } from '../../config';
import { failoverSettingsFrom } from './failover-settings';

export * from './cors-origins';
export * from './discovery-client';
export * from './failover-fetch';
export * from './failover-settings';

/** Configuración de AGHFailover de esta instancia, tomada del entorno ya validado. */
export const failoverSettings = () => failoverSettingsFrom(config);
