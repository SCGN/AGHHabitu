export interface ShutdownSteps {
  /** Detiene los trabajos periódicos que generan consultas nuevas. */
  stopBackgroundWork: () => void;
  /** Deja de aceptar peticiones y espera a las que están en curso: las que terminan pueden encolar eventos. */
  closeServer: () => Promise<unknown>;
  /** Entrega lo pendiente (eventos); puede no terminar si un destino no responde. */
  flushPending: () => Promise<unknown>;
  closeDatabase: () => Promise<unknown>;
  exit: (code: number) => void;
  flushTimeoutMs?: number;
  onError?: (step: string, error: unknown) => void;
}

const DEFAULT_FLUSH_TIMEOUT_MS = 8000;

/** Apagado ordenado (trabajos → servidor → pendientes → base de datos) e idempotente: una segunda señal no lanza otro apagado y lo pendiente no retiene el cierre más allá de un plazo. */
export function createShutdown(steps: ShutdownSteps): () => Promise<void> {
  let running: Promise<void> | undefined;
  const report = steps.onError ?? (() => undefined);

  const attempt = async (name: string, run: () => Promise<unknown> | void): Promise<void> => {
    try {
      await run();
    } catch (error) {
      report(name, error);
    }
  };

  const flushWithinTimeout = async (): Promise<void> => {
    let timer: NodeJS.Timeout | undefined;
    const expired = new Promise<void>((resolve) => (timer = setTimeout(resolve, steps.flushTimeoutMs ?? DEFAULT_FLUSH_TIMEOUT_MS)));
    await Promise.race([steps.flushPending(), expired]).finally(() => clearTimeout(timer));
  };

  return () =>
    (running ??= (async () => {
      await attempt('stopBackgroundWork', steps.stopBackgroundWork);
      await attempt('closeServer', steps.closeServer);
      await attempt('flushPending', flushWithinTimeout);
      await attempt('closeDatabase', steps.closeDatabase);
      steps.exit(0);
    })());
}
