import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

/** Foto de perfil con respaldo a las iniciales si no hay URL o la imagen no carga. Copia sincronizada por `scripts/sync-ui.js`. */
@Component({
  selector: 'gh-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (showImage()) {
      <img class="face" [src]="src()" [style.width.px]="size()" [style.height.px]="size()" alt="" width="40" height="40" loading="lazy" decoding="async" referrerpolicy="no-referrer" (error)="failedSrc.set(src() ?? null)" />
    } @else {
      <span class="face" aria-hidden="true" [style.width.px]="size()" [style.height.px]="size()" [style.font-size.px]="size() * 0.4">{{ initials() }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; flex: none; vertical-align: middle; }
    .face { display: inline-grid; place-items: center; border-radius: 50%; background: var(--primary); color: var(--primary-contrast); font-weight: 700; object-fit: cover; overflow: hidden; }
  `,
})
export class AvatarComponent {
  readonly src = input<string | null | undefined>(null);
  readonly name = input('');
  readonly size = input(28);

  protected readonly failedSrc = signal<string | null>(null);
  protected readonly showImage = computed(() => !!this.src() && this.failedSrc() !== this.src());
  protected readonly initials = computed(() =>
    this.name()
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join(''),
  );
}
