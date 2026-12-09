import { TestBed } from '@angular/core/testing';
import { AvatarComponent } from './avatar.component';

describe('AvatarComponent', () => {
  async function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(AvatarComponent);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    await fixture.whenStable();
    return fixture;
  }
  const root = (fixture: { nativeElement: unknown }) => fixture.nativeElement as HTMLElement;

  it('muestra la foto sin alt (decorativa) y sin enviar la página de origen', async () => {
    const fixture = await render({ src: 'https://lh3.googleusercontent.com/a/x=s256-c', name: 'Sergio González' });
    const img = root(fixture).querySelector('img')!;
    expect(img.getAttribute('src')).toBe('https://lh3.googleusercontent.com/a/x=s256-c');
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('sin URL muestra las iniciales', async () => {
    const fixture = await render({ src: null, name: 'Sergio González' });
    expect(root(fixture).querySelector('img')).toBeNull();
    expect(root(fixture).textContent?.trim()).toBe('SG');
  });

  it('si la imagen no carga, vuelve a las iniciales', async () => {
    const fixture = await render({ src: 'https://lh3.googleusercontent.com/a/rota', name: 'Ana López' });
    root(fixture).querySelector('img')!.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(root(fixture).querySelector('img')).toBeNull();
    expect(root(fixture).textContent?.trim()).toBe('AL');
  });

  it('una URL nueva vuelve a intentar la imagen tras un fallo anterior', async () => {
    const fixture = await render({ src: 'https://lh3.googleusercontent.com/a/rota', name: 'Ana' });
    root(fixture).querySelector('img')!.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    fixture.componentRef.setInput('src', 'https://lh3.googleusercontent.com/a/nueva');
    await fixture.whenStable();
    expect(root(fixture).querySelector('img')!.getAttribute('src')).toBe('https://lh3.googleusercontent.com/a/nueva');
  });
});
