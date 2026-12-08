import type { SatelliteKit } from './satellite-kit';

/**
 * Kit sin host (identidad propia, ADR 0002): no hay a quién preguntar. El acceso de los usuarios locales lo decide el rol de
 * su cuenta, los proyectos son locales y no hay actividad, notificaciones ni eventos que enviar. Mismo contrato que `SatelliteKit`.
 */
export function createStandaloneKit(): SatelliteKit {
  const noRules = async () => null;
  return {
    authenticate: async () => {
      throw new Error('El kit sin host no autentica: lo hace la identidad propia');
    },
    access: {
      resolve: async () => 'none',
      direct: noRules,
      directMany: async () => ({}),
      resolveProjects: async () => ({}),
      resolveMany: async () => ({}),
      projectDetails: async () => ({}),
      clear: () => undefined,
      size: () => 0,
    },
    settings: { get: async () => ({}) },
    databasePool: { get: async () => ({}) },
    handoff: {
      redeem: async () => {
        throw new Error('Esta aplicación no tiene host: no hay traspaso de sesión');
      },
    },
    events: { publishInBackground: () => undefined, flush: async () => undefined },
    relay: async () => {
      throw new Error('Esta aplicación no tiene host: no hay llamadas a través de él');
    },
    projects: { lookup: async () => null, list: async () => [], create: async () => null },
    users: { lookup: async () => [] },
    teams: { lookup: async () => [] },
    activity: { log: async () => undefined },
    notifications: { send: async () => undefined },
  } as unknown as SatelliteKit;
}
