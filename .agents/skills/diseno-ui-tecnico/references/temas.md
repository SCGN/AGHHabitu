# Temas y tokens

## Tokens semánticos

Todo componente usa solo estos nombres:

| Token | Uso |
|---|---|
| `bg` | Fondo de la página |
| `surface` | Paneles, barras laterales, tarjetas |
| `surfaceAlt` | Hover, filas alternas, campos, código |
| `border` | Bordes y divisores de 1px |
| `text` | Texto principal |
| `textMuted` | Texto secundario, placeholders |
| `accent` | Acción primaria, foco, selección, enlaces |
| `onAccent` | Texto sobre `accent` |
| `success` / `warning` / `danger` / `info` | Estados |

## Sistema, Claro y Oscuro (base neutra propia)

| Token | Claro | Oscuro |
|---|---|---|
| bg | #FAFAFA | #0C0C0E |
| surface | #FFFFFF | #141416 |
| surfaceAlt | #F4F4F5 | #1C1C1F |
| border | #E4E4E7 | #2A2A2E |
| text | #18181B | #FAFAFA |
| textMuted | #71717A | #A1A1AA |
| accent | #2563EB | #3B82F6 |
| onAccent | #FFFFFF | #0C0C0E |
| success | #16A34A | #4ADE80 |
| warning | #D97706 | #FBBF24 |
| danger | #DC2626 | #F87171 |
| info | #0891B2 | #22D3EE |

`Sistema` = Claro o Oscuro según el SO.

## Dracula

| Token | Valor |
|---|---|
| bg | #282A36 |
| surface | #303341 |
| surfaceAlt | #44475A |
| border | #44475A |
| text | #F8F8F2 |
| textMuted | #9AA5CE (o #6272A4 solo para texto no esencial) |
| accent | #BD93F9 (alternativas: #FF79C6, #8BE9FD) |
| onAccent | #282A36 |
| success | #50FA7B |
| warning | #FFB86C |
| danger | #FF5555 |
| info | #8BE9FD |

## One Dark Pro

| Token | Valor |
|---|---|
| bg | #282C34 |
| surface | #21252B |
| surfaceAlt | #2C313A |
| border | #3E4451 |
| text | #ABB2BF |
| textMuted | #7F848E |
| accent | #61AFEF (alternativas: #C678DD, #56B6C2) |
| onAccent | #21252B |
| success | #98C379 |
| warning | #E5C07B |
| danger | #E06C75 |
| info | #56B6C2 |

## Nord

| Token | Valor |
|---|---|
| bg | #2E3440 |
| surface | #3B4252 |
| surfaceAlt | #434C5E |
| border | #4C566A |
| text | #ECEFF4 |
| textMuted | #B0BACB |
| accent | #88C0D0 (alternativas: #81A1C1, #8FBCBB) |
| onAccent | #2E3440 |
| success | #A3BE8C |
| warning | #EBCB8B |
| danger | #BF616A |
| info | #81A1C1 |

## Gruvbox (oscuro)

| Token | Valor |
|---|---|
| bg | #282828 |
| surface | #32302F |
| surfaceAlt | #3C3836 |
| border | #504945 |
| text | #EBDBB2 |
| textMuted | #A89984 |
| accent | #FABD2F (alternativas: #FE8019, #8EC07C) |
| onAccent | #282828 |
| success | #B8BB26 |
| warning | #FE8019 |
| danger | #FB4934 |
| info | #83A598 |

## Monokai

| Token | Valor |
|---|---|
| bg | #272822 |
| surface | #2F302A |
| surfaceAlt | #3E3D32 |
| border | #49483E |
| text | #F8F8F2 |
| textMuted | #A6A28C |
| accent | #A6E22E (alternativas: #F92672, #66D9EF) |
| onAccent | #272822 |
| success | #A6E22E |
| warning | #FD971F |
| danger | #F92672 |
| info | #66D9EF |

## Notas

- `surface` y `textMuted` de Dracula, Nord, Gruvbox y Monokai están ajustados sobre la paleta original para conseguir contraste legible y jerarquía de capas. Conservan el aire del tema.
- Los acentos alternativos sirven para diferenciar apps entre sí: cada app elige uno y lo mantiene en todos los temas que lo admitan (si el tema no lo tiene, usa el `accent` principal del tema).
- Comprueba el contraste real de `textMuted` sobre `bg` antes de dar un tema por bueno.
