import { TestBed } from '@angular/core/testing';
import { IamSession } from '../../core/session';
import { FailoverStatus, FailoverStatusComponent } from './failover-status.component';

const connected = { host: '10.0.0.5', port: 5434, database: 'agh', readOnly: false };
const base: FailoverStatus = { enabled: true, node: { name: 'NAS', appKey: 'aghapp' }, connected };
const full: FailoverStatus = {
  ...base,
  app: { reachable: true, stale: false, activeServerName: 'P1', activeUrl: 'https://p1.test', servers: [{ name: 'P1', url: 'https://p1.test', priority: 1, health: 'Closed', adminState: 'Enabled', active: true }] },
  database: { reachable: true, stale: false, cluster: 'C', database: 'agh', activeNode: { name: 'AGH', host: 'nas.test', port: 5434 }, standbys: [{ name: 'Neon', host: 'neon.test', port: 5432 }] },
};

async function render(response: FailoverStatus | Error): Promise<string> {
  const request = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  TestBed.configureTestingModule({ providers: [{ provide: IamSession, useValue: { request } }] });
  const fixture = TestBed.createComponent(FailoverStatusComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  expect(request).toHaveBeenCalledWith('/admin/failover-status', { auth: true });
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('FailoverStatusComponent', () => {
  it('muestra el servidor de aplicación y la base de datos activos con sus réplicas', async () => {
    const text = await render(full);
    expect(text).toContain('NAS');
    expect(text).toContain('P1');
    expect(text).toContain('nas.test:5434');
    expect(text).toContain('Réplica: Neon');
    expect(text).toContain('lectura y escritura');
  });

  it('sin AGHFailover configurado lo indica', async () => {
    expect(await render({ ...base, enabled: false })).toContain('AGHFailover no está configurado');
  });

  it('si AGHFailover no responde lo avisa y marca la conexión como no confirmada', async () => {
    const text = await render({ ...full, app: { reachable: false, stale: false, servers: [] }, database: { reachable: false, stale: false, standbys: [] } });
    expect(text).toContain('AGHFailover no responde: no se puede confirmar qué servidor de aplicación');
    expect(text).toContain('no confirmado por AGHFailover');
  });

  it('muestra el error si falla la consulta', async () => {
    expect(await render(new Error('x'))).toContain('No se pudo consultar el estado de AGHFailover');
  });
});
