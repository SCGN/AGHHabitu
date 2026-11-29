import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AuthError, IamSession } from '../../core/session';

interface DatabaseNode {
  name: string;
  host: string;
  port: number;
  nodeType?: string;
}

interface DiscoverySection {
  reachable: boolean;
  stale: boolean;
}

export interface FailoverStatus {
  enabled: boolean;
  node: { name: string; appKey: string };
  app?: DiscoverySection & { activeServerName?: string; activeUrl?: string; servers: { name: string; url: string; priority: number; health: string; adminState: string; active: boolean }[] };
  database?: DiscoverySection & { cluster?: string; database?: string; activeNode?: DatabaseNode; standbys: DatabaseNode[] };
  connected: { host: string | null; port: number | null; database: string | null; readOnly: boolean | null; error?: string };
}

/** Owner: qué servidor de aplicación y de base de datos está usando AGHFailover en este momento. */
@Component({
  selector: 'fh-failover-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card stack" aria-label="Servidores en uso">
      <div class="row">
        <h2>Servidores en uso</h2>
        <button class="btn" type="button" (click)="load()" [disabled]="loading()">Actualizar</button>
      </div>
      @if (error(); as text) { <p class="error" role="alert">{{ text }}</p> }
      @if (status(); as s) {
        <p class="muted">Esta instancia: <strong>{{ s.node.name }}</strong> ({{ s.node.appKey }})</p>
        @if (!s.enabled) {
          <p>AGHFailover no está configurado en esta instancia.</p>
        } @else {
          @if (s.app; as app) {
            <h3>Aplicación</h3>
            @if (!app.reachable) {
              <p class="error" role="alert">AGHFailover no responde: no se puede confirmar qué servidor de aplicación está activo.</p>
            } @else {
              @if (app.stale) { <p class="muted">AGHFailover no responde ahora: se muestra el último valor conocido.</p> }
              <p>Activo: <strong>{{ app.activeServerName }}</strong> <span class="muted">{{ app.activeUrl }}</span></p>
              <table>
                <thead><tr><th>Servidor</th><th>Prioridad</th><th>Salud</th><th>Estado</th></tr></thead>
                <tbody>
                  @for (server of app.servers; track server.name) {
                    <tr><td>{{ server.name }} @if (server.active) { <strong>(activo)</strong> }</td><td>{{ server.priority }}</td><td>{{ server.health }}</td><td>{{ server.adminState }}</td></tr>
                  }
                </tbody>
              </table>
            }
          }
          @if (s.database; as db) {
            <h3>Base de datos</h3>
            @if (!db.reachable) {
              <p class="error" role="alert">AGHFailover no responde: no se puede confirmar qué base de datos está activa.</p>
            } @else {
              @if (db.stale) { <p class="muted">AGHFailover no responde ahora: se muestra el último valor conocido.</p> }
              <p>Cluster <strong>{{ db.cluster }}</strong> · base <strong>{{ db.database }}</strong></p>
              <p>Activo: <strong>{{ db.activeNode?.name }}</strong> <span class="muted">{{ db.activeNode?.host }}:{{ db.activeNode?.port }}</span></p>
              @for (standby of db.standbys; track standby.name) {
                <p class="muted">Réplica: {{ standby.name }} ({{ standby.host }}:{{ standby.port }})</p>
              }
            }
          }
        }
        <h3>Conexión real de esta instancia</h3>
        @if (s.connected.error) {
          <p class="error" role="alert">No se pudo consultar la base de datos conectada.</p>
        } @else {
          <p>
            {{ s.connected.host }}:{{ s.connected.port }} · base {{ s.connected.database }} ·
            {{ s.connected.readOnly ? 'solo lectura' : 'lectura y escritura' }}
            @if (s.enabled && s.database && !s.database.reachable) { <span class="muted">(no confirmado por AGHFailover)</span> }
          </p>
        }
      }
    </section>
  `,
})
export class FailoverStatusComponent implements OnInit {
  private readonly session = inject(IamSession);
  protected readonly status = signal<FailoverStatus | null>(null);
  protected readonly error = signal('');
  protected readonly loading = signal(false);

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.status.set(await this.session.request<FailoverStatus>('/admin/failover-status', { auth: true }));
    } catch (error) {
      this.error.set(error instanceof AuthError ? error.message : 'No se pudo consultar el estado de AGHFailover');
    } finally {
      this.loading.set(false);
    }
  }
}
