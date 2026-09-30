# Sistema de diseño GradualHQ (clientes Angular)

Fuente de verdad: `client/src/styles.scss` de cada app. Los tokens y las clases base son idénticos en GradualHQ, GradualHQ Kanban, GradualHQ Habitu y GradualHQ Document; el host añade clases propias (launcher, menú, auth-logo, password-input, roles-matrix). Si esta guía y el código discrepan, manda el código y se actualiza esta guía.

## Tokens (`:root`, modo claro / oscuro vía `prefers-color-scheme`)
| Token | Uso |
|---|---|
| `--bg` | Fondo de página |
| `--surface` | Tarjetas, paneles, inputs, cabecera, sidebar |
| `--surface-2` | Hover, elemento activo, fondos secundarios (columnas, tags) |
| `--text` / `--muted` | Texto principal / secundario, labels, metadatos |
| `--border` | Bordes de 1px y separadores |
| `--primary` / `--primary-contrast` | Acción principal, enlaces, foco, "hoy", seleccionado |
| `--danger` | Errores y acciones destructivas |
| `--ok` | Confirmaciones y estados correctos |
| `--radius` (10px) | Contenedores (`.card`, paneles). Controles y botones: 8px. Pills: 999px |
| `--gap` (16px) | Espaciado de contenedor. Internos: 4 / 6 / 8 / 12px |

Tinte sutil: `color-mix(in srgb, var(--primary) 10%, transparent)` (legible en ambos modos).
Tipografía: `system-ui`; tamaños relativos (`.7rem`–`1.15rem`); títulos con `h1–h3` globales.

## Clases globales
- Layout: `.row` (flex, gap 12, wrap), `.grid` (auto-fill 240px), `.stack` (separación vertical), `.shell`/`.shell-header`/`.shell-body`/`.sidebar`/`.content` (solo host y modo autónomo).
- Contenedores: `.card`, `.state-card` (estados vacío/error/sin permiso centrados), `.auth-page` + `.auth-card`.
- Controles: `.btn` + `.primary` | `.danger` | `.small`; `.field` (label envolviendo al control); `input/select/textarea` ya estilados.
- Texto y estado: `.muted`, `.error` (con `role="alert"`), `.info`, `.tag` (+ `.ok`/`.bad`), `.sr-only`.
- Tablas: `table/th/td` globales.

## Patrones de componente
- Standalone, `ChangeDetectionStrategy.OnPush`, signals (`signal`, `computed`, `input`, `output`, `model`), control flow `@if/@for/@empty` con `track`.
- Plantilla y estilos en línea (`template:` / `styles:`); nunca `templateUrl` ni `.scss` por componente.
- Errores: signal `error` + `<p class="error" role="alert">`; acciones async envueltas en un `run()` que limpia y fija el error.
- Optimismo: actualizar el signal, llamar a la API, revertir si falla.
- Permisos (satélites): `injectCan()` → ocultar (`@if (can('…'))`) o deshabilitar un bloque (`<fieldset class="bare" [disabled]>`, con `.bare` local que quita borde y padding).
- Lógica pura (cálculos, fechas, filtros) en `core/*.ts` con su spec; el componente solo pinta.
- Paneles laterales: `width: min(420px, 100%)`, `position: sticky`; en móvil pasan a ancho completo.
- Iconografía actual: caracteres/emoji Unicode (✕ ⋯ ＋ 📅 💬 📎 ☑ 🔁). Todo botón solo-icono lleva `aria-label`.

## Checklist antes de dar por terminado
**Responsive**
- [ ] Breakpoint único `@media (max-width: 760px)`: layouts en fila pasan a columna, paneles a ancho completo. Excepción documentada: overlays a pantalla completa por debajo de 1024px.
- [ ] Sin scroll horizontal de página; el scroll horizontal solo dentro de contenedores (p. ej. columnas Kanban) con `min-width: 0` en el flex padre.
- [ ] Textos largos: `overflow-wrap: anywhere` o `text-overflow: ellipsis` con `title`.

**Modo oscuro**
- [ ] Ningún color literal salvo datos (prioridad, color de proyecto/etiqueta) y texto blanco sobre ellos con contraste suficiente.
- [ ] Sombras y overlays con `rgba(0,0,0,…)`, no grises fijos.

**Accesibilidad**
- [ ] Elementos clicables son `<button>` o `<a>`; si no, `tabindex="0"` + `(keydown.enter)`.
- [ ] `aria-label` en controles sin texto; `aria-current` en pestañas/navegación activa; roles en diálogos (`role="dialog"`) y rejillas.
- [ ] Esc cierra paneles/diálogos; el foco vuelve al disparador.
- [ ] Foco visible (no quitar `outline` sin sustituto).

**Contenido**
- [ ] Textos en castellano, tono breve; confirmación (`window.confirm` o diálogo) antes de acciones destructivas.
- [ ] Estados definidos: cargando, vacío (`@empty`), error y sin permiso.
- [ ] Fechas con `toLocaleDateString(undefined, …)`; semana empieza en lunes.

**Movimiento**
- [ ] Transiciones 200–320ms, `cubic-bezier(0,0,.2,1)` o easeOutCubic; animar `transform`/`opacity`, no `width`.
- [ ] En animaciones nuevas, desactivarlas con `@media (prefers-reduced-motion: reduce)` (aún no se usa en ninguna app: se introduce con la primera).
