export interface Disconnectable {
  $disconnect(): Promise<unknown>;
}

export interface RetiringClients<T extends Disconnectable> {
  /** El cliente termina sus consultas en curso durante `graceMs` y se cierra; nunca conviven más de `max` retirándose. */
  retire(client: T, graceMs: number): void;
  /** Cierra ya todos los que siguen retirándose (apagado del proceso). */
  closeAll(): Promise<void>;
}

export interface RetiringClientsOptions {
  max: number;
  /** Programa `run` tras `ms` y devuelve cómo cancelarlo (pruebas). */
  schedule?: (run: () => void, ms: number) => () => void;
}

const unrefTimer = (run: () => void, ms: number): (() => void) => {
  const timer = setTimeout(run, ms);
  timer.unref();
  return () => clearTimeout(timer);
};

/** Cada cambio de nodo o de ajustes deja un pool antiguo; sin tope, cambios seguidos acumularían pools (y conexiones) hasta agotar `max_connections`. */
export function createRetiringClients<T extends Disconnectable>(options: RetiringClientsOptions): RetiringClients<T> {
  const schedule = options.schedule ?? unrefTimer;
  const retiring: { client: T; cancel: () => void }[] = [];

  const close = (entry: { client: T; cancel: () => void }): void => {
    entry.cancel();
    const index = retiring.indexOf(entry);
    if (index >= 0) retiring.splice(index, 1);
    void entry.client.$disconnect().catch(() => undefined);
  };

  return {
    retire(client, graceMs) {
      const entry: { client: T; cancel: () => void } = { client, cancel: () => undefined };
      entry.cancel = schedule(() => close(entry), graceMs);
      retiring.push(entry);
      while (retiring.length > options.max) close(retiring[0]!);
    },
    async closeAll() {
      const pending = retiring.splice(0).map(({ client, cancel }) => (cancel(), client.$disconnect().catch(() => undefined)));
      await Promise.all(pending);
    },
  };
}
