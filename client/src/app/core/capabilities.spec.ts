import { TestBed } from '@angular/core/testing';
import type { GradualSession } from '@gradualhq/contracts/schemas';
import { injectCan } from './capabilities';
import { HABITU_SESSION } from './session';

function canFor(session: Partial<GradualSession>) {
  TestBed.configureTestingModule({ providers: [{ provide: HABITU_SESSION, useValue: { appKey: 'gradualhq-habitu', role: 'member', ...session } }] });
  return TestBed.runInInjectionContext(() => injectCan());
}

describe('injectCan', () => {
  it('un Interesado solo consulta', () => {
    const can = canFor({ capabilities: ['growth.view'] });
    expect(can('growth.view')).toBe(true);
    expect(can('goal.manage')).toBe(false);
  });

  it('sin capacidades del host, un miembro gestiona su crecimiento pero no configura el XP', () => {
    const can = canFor({});
    expect(can('area.manage')).toBe(true);
    expect(can('journal.write')).toBe(true);
    expect(can('xp.configure')).toBe(false);
  });
});
