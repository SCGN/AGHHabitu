# Lente W — Web: semantica, CSS moderno, rendimiento y accesibilidad

Severidad: BLOQUEA / AVISA / NOTA. Respeta el framework y el sistema de diseño del repo (tokens, componentes). Para crear o rediseñar pantallas, carga tambien la skill `diseno-ui-tecnico`. Accesibilidad detallada: `programacion.md` P4.

## W1. HTML semantico
- BLOQUEA: `div`/`span` con `onclick` como botones o enlaces (usar `<button>`/`<a href>`); formularios sin `<label for>` o sin `name`/`autocomplete` adecuado; imagenes sin `alt` (vacio si es decorativa); un documento sin `lang`, `<title>` ni `viewport`.
- AVISA: no usar landmarks (`header`, `nav`, `main` unico, `aside`, `footer`, `section` con titulo, `article`); jerarquia de encabezados rota (un `h1`, sin saltos); listas simuladas con `div`; tablas de maquetacion (usar `table` solo para datos, con `th scope`/`caption`); `div` para encabezados; `<dialog>`/`<details>` disponibles pero reimplementados; ARIA redundante o incorrecto (primera regla: no usar ARIA si existe elemento nativo).
- AVISA: `input` con `type` generico en lugar de `email`, `tel`, `number`, `date`, `search`, `url`; falta de `inputmode`; validacion solo en cliente (repetir en servidor).
- NOTA: microdatos/JSON-LD si aporta SEO; `rel="noopener"` en `target="_blank"`.

## W2. CSS moderno y sistema de diseño
- AVISA: valores fijos de color/espacio/tipografia en lugar de tokens (custom properties `--token`); sin tema claro/oscuro si el sistema lo define (`prefers-color-scheme`, `color-scheme`); `!important` y especificidad en cascada ad hoc (usar `@layer`, selectores planos, `:where()`).
- AVISA: maquetacion con `float`/tablas/posicionamiento absoluto donde corresponde Grid/Flexbox; Grid para estructura 2D y Flexbox para 1D; `gap` en lugar de margenes entre hijos; `aspect-ratio`, `min()/max()/clamp()`, `inset`, propiedades logicas (`margin-inline`) y `:has()` cuando simplifican.
- AVISA: `px` en tipografia y espaciados que deben escalar: usar `rem`/`em`, `ch` para medidas de texto, `%/fr/vw/dvh` para fluidez; media queries por dispositivo en lugar de por contenido; container queries (`@container`) para componentes reutilizables; mobile-first.
- AVISA: sin `:focus-visible` visible; animaciones sin `prefers-reduced-motion`; altura fija que corta contenido; texto en imagenes.
- NOTA: CSS anidado nativo, `@property`, view transitions: usar solo si el soporte objetivo lo permite (comprobar baseline/browserslist).

## W3. Rendimiento y Core Web Vitals (percentil 75, movil)
Objetivos: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1.
- BLOQUEA: scripts sincronos bloqueantes en `<head>` sin necesidad; imagen principal (LCP) con `loading="lazy"`; imagenes/iframes sin dimensiones (`width`/`height` o `aspect-ratio`) que causan CLS.
- AVISA: imagenes en JPEG/PNG cuando es posible AVIF/WebP (con `<picture>` y fallback), sin `srcset`/`sizes` responsive, sin compresion, fuera de pantalla sin `loading="lazy"` + `decoding="async"`; imagen LCP sin `fetchpriority="high"`; SVG sin optimizar; GIF animado (usar video/AVIF).
- AVISA: fuentes sin `font-display: swap`, sin subconjunto ni formato WOFF2, sin autoalojar (privacidad: Google Fonts por CDN transfiere IP, ver P3); mas de 2-3 familias/pesos.
- AVISA: JS pesado en el hilo principal (tareas > 50 ms): dividir, `defer`/`async`, carga diferida de rutas y componentes, evitar re-render innecesario, `content-visibility: auto` en listas largas; listas largas sin virtualizacion/paginacion; manejadores de eventos costosos sin `passive`/debounce.
- AVISA: sin cache HTTP adecuada (`Cache-Control` inmutable con hash en nombre), sin compresion (Brotli/gzip), sin preconnect a origenes criticos, CSS critico no priorizado; bundles sin analisis (presupuesto de tamaño) y dependencias grandes para uso trivial.
- Verificar: Lighthouse/PageSpeed y trazas de rendimiento del navegador; datos de campo (CrUX/web-vitals) si existen.

## W4. Resiliencia y compatibilidad
- AVISA: sin estados de carga/vacio/error en vistas con datos asincronos; sin manejo offline cuando el producto lo promete (service worker con estrategia de cache explicita); sin mejora progresiva (funciona sin JS en lo esencial si aplica); sin `browserslist` y sin prueba en los navegadores objetivo.
- AVISA: SPA sin gestion de foco y titulo al cambiar de ruta; URL sin estado compartible; `localStorage` para datos sensibles (ver P1).

## W5. Seguridad del navegador
- BLOQUEA: `innerHTML`/`dangerouslySetInnerHTML`/`v-html`/`bypassSecurityTrust*` con datos no saneados; `eval`/`new Function`; `postMessage` sin comprobar `origin`; tokens en `localStorage` expuestos a XSS cuando una cookie `HttpOnly` es viable.
- AVISA: sin CSP; recursos de terceros sin SRI y sin necesidad; cookies/analitica sin consentimiento (ver P3).

## W6. Responsive y multi-dispositivo (movil, tablet, desktop, TV/ultra-wide, plegables)
Objetivo: mismo contenido y funciones en todos los tamaños, legible y usable sin scroll horizontal ni zoom forzado.
Matriz minima de anchos (CSS px): 320 · 375/414 (movil) · 768 (tablet vertical) · 1024 (tablet horizontal/portatil) · 1440 (desktop) · 1920+ (grande). Ademas: orientacion vertical/horizontal, zoom 200 %, texto ampliado al 200 %.
- BLOQUEA: sin `<meta name="viewport" content="width=device-width, initial-scale=1">`; scroll horizontal a 320 px (`scrollWidth > innerWidth`); contenido o acciones inaccesibles en movil; `user-scalable=no`/`maximum-scale=1` (bloquea zoom); ancho fijo en px en contenedores, tablas, imagenes o iframes sin `max-inline-size: 100%`.
- AVISA: diseño de escritorio recortado hacia movil en lugar de **mobile-first**; breakpoints por dispositivo en lugar de por contenido (usar 2-4 puntos de ruptura en `em`/`rem` guardados como tokens); componentes que no usan `@container` pudiendo hacerlo; tipografia sin escala fluida (`clamp()`), lineas de texto > 75 ch o < 30 ch.
- AVISA: objetivos tactiles < 24x24 px (minimo WCAG 2.2) y recomendado ≥ 44x44 px con separacion; hover como unica via de acceso (usar `@media (hover: hover) and (pointer: fine)` para mejoras y alternativa tactil/teclado); gestos sin alternativa de un solo toque.
- AVISA: `100vh` en movil (usar `dvh`/`svh`/`lvh`); sin `env(safe-area-inset-*)` en pantallas con notch/barras; elementos `position: fixed` que tapan contenido o el teclado virtual; formularios sin `inputmode`/`autocomplete`/`type` correctos (teclado movil adecuado); tablas anchas sin estrategia (contenedor con scroll accesible, cards apiladas o columnas priorizadas); menus sin patron movil (disclosure `button` con `aria-expanded`).
- AVISA: imagenes sin `srcset`/`sizes` ni `<picture>` con recorte por viewport (art direction); video/mapas/iframes sin `aspect-ratio`; densidad 1x/2x/3x no contemplada; `prefers-color-scheme`, `prefers-reduced-motion`, `prefers-contrast` y `forced-colors` ignorados; sin estilos de impresion si el producto imprime.
- AVISA: rendimiento en red/CPU de gama baja: presupuesto movil (≤ ~170 KB JS comprimido en ruta inicial como referencia), LCP ≤ 2.5 s y INP ≤ 200 ms con emulacion 4G lenta y CPU x4 (ver W3).
- Verificar con aserciones automaticas (coste de tokens ≈ 0): en cada ancho de la matriz, 1) `document.documentElement.scrollWidth <= window.innerWidth`; 2) objetivos tactiles ≥ 24 px; 3) sin solapes ni elementos fuera de viewport; 4) axe sin violaciones; 5) Lighthouse movil. Herramientas: Playwright (`devices`, `setViewportSize`, `emulateMedia`), Chrome DevTools device mode, BrowserStack/Sauce para dispositivos reales. Mira capturas solo ante una duda visual concreta y a una sola resolucion reducida.
- NOTA: PWA instalable (manifest, iconos maskable, `display`, `theme-color`) si el producto lo promete; plegables (`@media (horizontal-viewport-segments: 2)`) solo si es objetivo.
