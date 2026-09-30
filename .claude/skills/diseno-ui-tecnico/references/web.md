# Web (React y Angular): tokens y selector de tema

Base común: variables CSS sobre `:root` y un atributo `data-theme` en `<html>`. Los componentes solo usan `var(--...)`.

## 1. Tokens (`tokens.css`)

```css
:root {
  --radius-control: 6px;
  --radius-panel: 10px;
  --font-sans: "Geist", system-ui, sans-serif;
  --font-mono: "Geist Mono", ui-monospace, monospace;

  /* Claro (por defecto) */
  --bg: #FAFAFA; --surface: #FFFFFF; --surface-alt: #F4F4F5; --border: #E4E4E7;
  --text: #18181B; --text-muted: #71717A;
  --accent: #2563EB; --on-accent: #FFFFFF;
  --success: #16A34A; --warning: #D97706; --danger: #DC2626; --info: #0891B2;
  color-scheme: light;
}

[data-theme="dark"] {
  --bg: #0C0C0E; --surface: #141416; --surface-alt: #1C1C1F; --border: #2A2A2E;
  --text: #FAFAFA; --text-muted: #A1A1AA;
  --accent: #3B82F6; --on-accent: #0C0C0E;
  --success: #4ADE80; --warning: #FBBF24; --danger: #F87171; --info: #22D3EE;
  color-scheme: dark;
}

[data-theme="dracula"] {
  --bg: #282A36; --surface: #303341; --surface-alt: #44475A; --border: #44475A;
  --text: #F8F8F2; --text-muted: #9AA5CE;
  --accent: #BD93F9; --on-accent: #282A36;
  --success: #50FA7B; --warning: #FFB86C; --danger: #FF5555; --info: #8BE9FD;
  color-scheme: dark;
}

/* Repetir el bloque para one-dark, nord, gruvbox y monokai con los valores de temas.md */

body { background: var(--bg); color: var(--text); font-family: var(--font-sans); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.panel { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-panel); }
.mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
```

## 2. Aplicar el tema antes del primer pintado

Pon este script en el `<head>` de `index.html`, antes de cargar la app:

```html
<script>
  (function () {
    try {
      var pref = localStorage.getItem("theme") || "system";
      var t = pref === "system"
        ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
        : pref;
      document.documentElement.setAttribute("data-theme", t);
    } catch (e) {}
  })();
</script>
```

Valores guardados: `system`, `light`, `dark`, `dracula`, `one-dark`, `nord`, `gruvbox`, `monokai`.

## 3. React

```tsx
import { createContext, useContext, useEffect, useState, ReactNode } from "react";

export const THEMES = [
  { id: "system", label: "Sistema" }, { id: "light", label: "Claro" },
  { id: "dark", label: "Oscuro" }, { id: "dracula", label: "Dracula" },
  { id: "one-dark", label: "One Dark Pro" }, { id: "nord", label: "Nord" },
  { id: "gruvbox", label: "Gruvbox" }, { id: "monokai", label: "Monokai" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

const Ctx = createContext<{ theme: ThemeId; setTheme: (t: ThemeId) => void }>(null!);
export const useTheme = () => useContext(Ctx);

function apply(theme: ThemeId) {
  const resolved = theme === "system"
    ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    : theme;
  document.documentElement.setAttribute("data-theme", resolved);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(
    () => (localStorage.getItem("theme") as ThemeId) || "system"
  );

  useEffect(() => {
    apply(theme);
    if (theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => apply("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [theme]);

  const setTheme = (t: ThemeId) => {
    localStorage.setItem("theme", t);
    setThemeState(t);
  };

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}
```

Selector: lista de 8 opciones (`role="radiogroup"`), cada una con nombre + 3 muestras de color (`--bg`, `--surface`, `--accent` del tema, que se definen con un `data-theme` local en la fila para la vista previa).

## 4. Angular (servicio con signals)

```ts
import { Injectable, signal, effect } from '@angular/core';

export type ThemeId = 'system' | 'light' | 'dark' | 'dracula' | 'one-dark' | 'nord' | 'gruvbox' | 'monokai';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly themes: { id: ThemeId; label: string }[] = [
    { id: 'system', label: 'Sistema' }, { id: 'light', label: 'Claro' },
    { id: 'dark', label: 'Oscuro' }, { id: 'dracula', label: 'Dracula' },
    { id: 'one-dark', label: 'One Dark Pro' }, { id: 'nord', label: 'Nord' },
    { id: 'gruvbox', label: 'Gruvbox' }, { id: 'monokai', label: 'Monokai' },
  ];
  readonly theme = signal<ThemeId>((localStorage.getItem('theme') as ThemeId) || 'system');

  constructor() {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', () => this.apply());
    effect(() => {
      localStorage.setItem('theme', this.theme());
      this.apply();
    });
  }

  set(id: ThemeId) { this.theme.set(id); }

  private apply() {
    const t = this.theme();
    const resolved = t === 'system'
      ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : t;
    document.documentElement.setAttribute('data-theme', resolved);
  }
}
```

Si la app usa Angular Material, mapea sus variables de sistema (`--mat-sys-*`) a los tokens de arriba en lugar de duplicar colores.

## 5. Node/Express con vistas propias

Si el backend sirve HTML, incluye `tokens.css` y el script del punto 2 en la plantilla base. No hace falta más.
