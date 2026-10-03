/**
 * Contratos con el host, definidos localmente (sin paquete compartido). Su compatibilidad con la especificación
 * publicada por el host (`openapi/platform.json`, copia fijada) la comprueba `contracts.conformance.test.ts`.
 */
export * from './common';
export * from './auth';
export * from './capabilities';
export * from './events';
export * from './cards';
export * from './access';
export * from './federation';
export * from './platform';
