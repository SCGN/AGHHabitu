import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HabituApi } from '../../core/habitu-api';
import { HABITU_SESSION } from '../../core/session';
import { RankingComponent } from './ranking.component';

describe('RankingComponent', () => {
  it('muestra la foto de quien la tiene y las iniciales de quien no', async () => {
    const api = {
      leaderboard: vi.fn().mockResolvedValue({
        enabled: true,
        entries: [
          { userId: 'u1', userName: 'Ana López', avatarUrl: 'https://lh3.googleusercontent.com/a/ana=s256-c', totalXp: 120 },
          { userId: 'u2', userName: 'Bruno Díaz', avatarUrl: null, totalXp: 80 },
        ],
      }),
      setXpEnabled: vi.fn(),
    };
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: HabituApi, useValue: api }, { provide: HABITU_SESSION, useValue: { user: { id: 'u1' } } }] });
    const fixture = TestBed.createComponent(RankingComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(api.leaderboard).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 5));
    fixture.detectChanges();
    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')];
    expect(rows[0]!.querySelector('img')!.getAttribute('src')).toBe('https://lh3.googleusercontent.com/a/ana=s256-c');
    expect(rows[1]!.querySelector('img')).toBeNull();
    expect(rows[1]!.querySelector('gh-avatar')!.textContent!.trim()).toBe('BD');
  });
});
