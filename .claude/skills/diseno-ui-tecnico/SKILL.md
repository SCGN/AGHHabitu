---
name: diseno-ui-tecnico
description: Guía de diseño para toda interfaz (Flutter, React, Angular, HTML) con 12 arquetipos seleccionables agrupados en ingeniería técnica y producto moderno/juvenil/profesional, con tokens semánticos y selector de 8 temas (Sistema, Claro, Oscuro, Dracula, One Dark Pro, Nord, Gruvbox, Monokai). Úsala SIEMPRE que se cree, modifique o rediseñe una pantalla, componente, app, dashboard o web, aunque el usuario no mencione diseño, estilo ni temas. Responde y documenta en español.
---

# Diseño UI: minimalista y técnico, con temas y arquetipos

Toda la UI se construye sobre un **arquetipo de diseño base**, **tokens semánticos** (nunca colores sueltos) y un **selector de tema** con 8 opciones. Responde y documenta en español.

## Flujo obligatorio

1. Elige uno de los **12 arquetipos frontend** según la naturaleza y público objetivo de la aplicación (ver sección "Arquetipos").
2. Lee `references/arquetipos.md` para las especificaciones completas del estilo seleccionado.
3. Lee `references/temas.md` (paletas y mapeo a tokens semánticos).
4. Lee la referencia del stack que toque: `references/flutter.md` o `references/web.md` (React y Angular).
5. Antes de escribir código, declara en una sola línea: arquetipo elegido, tema por defecto, pareja tipográfica y acento.
6. Construye usando solo tokens y las reglas del arquetipo. Cero hex escritos en widgets o componentes.
7. Revisa la lista "Evitar" antes de entregar.

## Arquetipos de diseño frontend (selecciona uno por aplicación)

Toda la aplicación debe regirse de manera coherente por uno de estos 12 arquetipos (detalles en `references/arquetipos.md` y vistas previas en `references/assets/`):

### Bloque A: Ingeniería, Herramientas y Alta Densidad Técnica
1. **DevConsole** (Consola Técnica / Hacker CLI):
   - Dominancia monoespaciada (JetBrains Mono/Fira Code), radio de 2-4px, telemetría compacta en cabecera, acento verde terminal (`#10b981`) o ámbar, cero sombras.
   - Ideal para DevOps, terminales interactivas, paneles de base de datos y herramientas CLI.
2. **Clean Nórdico** (Studio / Minimalismo Escandinavo):
   - Claridad funcional, generoso espacio en blanco, contrastes serenos (hielo/carbón), radio de 8-12px, acento azul gélido (`#5e81ac`), Geist Sans.
   - Ideal para documentación técnica, suites de productividad y portales de usuario.
3. **Enterprise Grid** (Data Matrix / Analítica Corporativa):
   - Alta densidad informativa para visualización masiva (tipo Datadog/Grafana), tablas extensas ordenables con badges de estado, KPIs con micro-sparklines, radio de 4px, acento azul cobalto (`#2563eb`).
   - Ideal para finanzas, observabilidad, auditorías y monitoreo industrial.
4. **Modular Dock** (Studio IDE / Workbench):
   - Entorno multicapa con paneles acoplables tipo IDE (estilo VS Code/Figma), barra de pestañas superior, inspector derecho y consola inferior, radio de 4px, acento púrpura (`#a855f7`).
   - Ideal para editores de código/datos, modeladores e inspectores avanzados.
5. **Obsidian Craft** (Linear Dark / Alta Gama):
   - Software artesanal de máxima sofisticación (tipo Linear/Raycast), fondo negro profundo, bordes con micro-resplandor, paleta flotante (`Cmd+K`), tarjetas fluidas, radio de 8-10px, acento violeta neón o cian.
   - Ideal para SaaS modernos, bug trackers y plataformas colaborativas.
6. **Neo Industrial** (Swiss Grid / Brutalismo Técnico):
   - Diseño industrial funcionalista suizo tipo sintetizador hardware (tipo Teenage Engineering/Dieter Rams), cuadrícula de 2px, módulos numerados (`01 // CONFIG`), pulsadores táctiles, **radio 0px** (esquinas vivas a 90°), acento naranja seguridad (`#ff5722`).
   - Ideal para IoT, consolas de audio, simuladores y sistemas científicos.

### Bloque B: Moderno, Producto, Juvenil y Profesional
7. **Vibrant Neo-Bank** (Fintech Dinámica / Neobanco Juvenil):
   - Dinamismo financiero juvenil de alta fidelidad (estilo Revolut, CashApp, Monzo), Bento grid con tarjetas de acento en degradado lima/cian/morado, gráficas Bezier suaves, avatares circulares y radio orgánico de 16-20px.
   - Ideal para fintech, billeteras digitales, apps de suscripciones y finanzas personales.
8. **Bento Modernist** (SaaS Creativo / Bento Grid UI):
   - Mosaico modular asimétrico de proporción áurea (estilo Apple, Vercel, Supabase), tarjeta Hero con snippets de código o previsualización, micro-tarjetas de latencia/throughput, monitores de nodos y radio de 16-20px, acento ámbar solar (`#f59e0b`).
   - Ideal para páginas de producto SaaS, plataformas cloud y herramientas para creadores.
9. **Cyber Pop** (Neo-Brutalismo Pop / Juvenil Disruptivo):
   - Estética retro-digital lúdica y atrevida (estilo Gumroad, Figma Community, BeReal), fondo amarillo eléctrico con tarjetas pastel saturadas (cian, menta, rosa), **bordes negros gruesos de 3px y sombras duras sólidas a 45° sin difuminar**, tipografía display Black 900.
   - Ideal para comunidades tech jóvenes, hackathons, plataformas creativas y drops de productos.
10. **Aurora Glass** (Cosmic Spatial / Modern Glassmorphism):
    - Interfaz etérea espacial con transparencias y vidrio esmerilado (estilo VisionOS, Arc Browser, Raycast Aurora), fondo cósmico con orbes de gradiente difuso, paneles con `backdrop-filter: blur(24px)` y bordes translúcidos de luz blanca, acento celeste luminoso (`#38bdf8`), radio de 20-24px.
    - Ideal para audio/video espacial, reproductores multimedia, portales de IA y experiencias inmersivas.
11. **Corporate Luxe** (Executive Clean / Consultoría & Banca Privada):
    - Máxima distinción corporativa, sobriedad institucional y elegancia editorial (estilo Mercury Bank, Stripe Atlas, McKinsey), fondo azul marino imperial (`#080e1a`), acento oro viejo noble (`#d97706`) y esmeralda, tipografía con serifa moderna para títulos y sans técnica para datos, radio sutil de 4-6px.
    - Ideal para banca privada, fondos de inversión, consultoría estratégica y gobierno corporativo.
12. **Playful Pastel** (Gamified Learning / Educativo Juvenil):
    - Amigable, accesible y diseñado para gamificación sin fatiga cognitiva (estilo Duolingo, Notion Edu), fondo lavanda suave, tarjetas blancas con reborde pastel, **botones chunky 3D con relieve inferior táctil pulsable**, barras de progreso gruesas, racha de días (streak) y gemas XP, radio de 20-24px.
    - Ideal para e-learning, formación técnica de juniors, apps de hábitos y onboarding.

## Selector de tema

Opciones, en este orden: **Sistema, Claro, Oscuro, Dracula, One Dark Pro, Nord, Gruvbox, Monokai**.

- Sistema sigue al SO y alterna entre Claro y Oscuro.
- Los 5 temas con nombre son oscuros.
- La elección se guarda en local y se aplica **antes del primer pintado** (sin parpadeo).
- Sitúalo en Ajustes > Apariencia, con una vista previa de 3 franjas de color (fondo, superficie, acento) junto al nombre de cada tema.

## Evitar

- Degradados, fondos con brillo o efectos de vidrio fuera de los arquetipos que explícitamente los definen (`Aurora Glass`, `Vibrant Neo-Bank`).
- Cuadrículas de tarjetas idénticas como recurso por defecto: alterna tablas, listas, paneles divididos y Bento grids.
- Etiquetas en MAYÚSCULAS con letra espaciada sobre cada título (salvo en `Neo Industrial` y `Corporate Luxe`).
- Iconos dentro de círculos de color arbitrarios sin función semántica.
- Inter, Roboto y Arial como elección por defecto sin criterio.
- Blanco puro (#FFF) como fondo de página y negro puro (#000) como fondo oscuro (salvo en `Cyber Pop` y `Obsidian Craft`).
- Centrar todo. Alinea a la izquierda y usa una rejilla clara.

## Calidad mínima

- Contraste de texto normal de al menos 4.5:1 en los 8 temas (comprueba `textMuted` sobre `bg`).
- Navegable con teclado, foco visible, objetivos táctiles de 44px en móvil.
- Responsive desde 360px de ancho.
- Probar la pantalla en Claro, en Oscuro y en el tema nativo del arquetipo.
