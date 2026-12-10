import { TestBed } from '@angular/core/testing';
import { NavIconComponent, NavIconName, navIconForApp } from './nav-icon.component';

describe('NavIconComponent', () => {
  it('dibuja un trazo para el icono pedido y lo oculta a los lectores de pantalla', async () => {
    const fixture = TestBed.createComponent(NavIconComponent);
    fixture.componentRef.setInput('name', 'users' satisfies NavIconName);
    await fixture.whenStable();
    const svg = (fixture.nativeElement as HTMLElement).querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.querySelector('path')!.getAttribute('d')).toMatch(/^M/);
  });

  it('asigna icono a cada aplicación conocida y uno genérico a las demás', () => {
    expect(navIconForApp('gradualhq-kanban')).toBe('tasks');
    expect(navIconForApp('gradualhq-document')).toBe('documents');
    expect(navIconForApp('gradualhq-habitu')).toBe('growth');
    expect(navIconForApp('tercera-app')).toBe('apps');
    expect(navIconForApp(undefined)).toBe('apps');
  });
});
