import cron, { ScheduledTask } from 'node-cron';
import { AreaSnapshotService } from './area-snapshots.service';

export class AreaSnapshotCronService {
  private static task: ScheduledTask | null = null;

  static start() {
    if (this.task) return;
    // Todos los lunes a las 00:10
    this.task = cron.schedule('10 0 * * 1', async () => {
      console.log('[AreaSnapshotCron] Generando snapshots semanales de Áreas de Vida...');
      await AreaSnapshotService.generateForAllOrgs();
      console.log('[AreaSnapshotCron] Snapshots generados.');
    });
    console.log('[AreaSnapshotCron] Programado (lunes 00:10).');
  }

  static stop() {
    this.task?.stop();
    this.task = null;
  }
}
