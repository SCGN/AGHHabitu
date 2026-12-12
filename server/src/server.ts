import { buildApp } from './app';
import { createShutdown } from './shared/graceful-shutdown';
import { closeDatabase } from './shared/prisma';
import { startAuditOutbox, stopAuditOutbox } from './shared/audit-outbox';
import { config } from './config';
import { AreaSnapshotCronService } from './modules/area-snapshots/area-snapshot-cron.service';
import { WeeklyActionService } from './modules/weekly-actions/weekly-actions.service';
import { privacyService } from './modules/iam/privacy.service';
import { startDatabaseFailover } from './shared/database-failover';
import { startPoolSettingsSync } from './shared/database-pool';
import { DatabaseInitService } from './shared/db-init';
import { purgeExpiredNonces, services } from './shared/services';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const NONCE_PURGE_INTERVAL_MS = 60 * 60 * 1000;

/** Milisegundos hasta el próximo domingo a las 00:00 UTC (si ya es domingo 00:00 exacto, dentro de una semana). */
export function msUntilNextSundayUtc(now: Date = new Date()): number {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  next.setUTCDate(next.getUTCDate() + ((7 - next.getUTCDay()) % 7));
  return next.getTime() > now.getTime() ? next.getTime() - now.getTime() : WEEK_MS;
}

/** Archiva las acciones semanales de la semana en curso cada domingo a las 00:00 UTC (setTimeout recursivo: sin deriva). */
function scheduleWeeklyArchive(log: { info: (msg: string) => void; error: (err: unknown, msg: string) => void }): void {
  const timer = setTimeout(async () => {
    try {
      log.info(`Acciones semanales archivadas: ${await WeeklyActionService.archiveCurrentWeekGlobal()}`);
    } catch (error) {
      log.error(error, 'Error archivando las acciones semanales');
    }
    scheduleWeeklyArchive(log);
  }, msUntilNextSundayUtc());
  timer.unref();
}

async function start() {
  try {
    await DatabaseInitService.ensureDatabaseAndSchema(await startDatabaseFailover());
    const app = await buildApp();
    startAuditOutbox();
    await startPoolSettingsSync(app.log);

    const purgeAccounts = () =>
      privacyService()
        .purgeExpired()
        .then((count) => count > 0 && app.log.info(`Bajas: ${count} usuario(s) purgados`))
        .catch((error) => app.log.error(error, 'Error en la purga de bajas'));
    void purgeAccounts();
    setInterval(purgeAccounts, 24 * 60 * 60 * 1000).unref();

    scheduleWeeklyArchive(app.log);
    AreaSnapshotCronService.start();
    setInterval(() => purgeExpiredNonces().catch((error) => app.log.error(error, 'Error al purgar nonces')), NONCE_PURGE_INTERVAL_MS).unref();

    const shutdown = createShutdown({
      stopBackgroundWork: stopAuditOutbox,
      closeServer: () => app.close(),
      flushPending: () => services().events.flush(),
      closeDatabase,
      exit: (code) => process.exit(code),
      onError: (step, error) => app.log.error(error, `Error en el apagado (${step})`),
    });
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);

    await app.listen({ port: config.PORT, host: '0.0.0.0' });
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

if (require.main === module) void start();
