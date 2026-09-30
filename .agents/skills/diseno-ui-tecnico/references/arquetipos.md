# Arquetipos de Diseño Frontend

Doce estilos visuales técnicos y de producto predefinidos para elegir antes de construir la aplicación. Toda la interfaz (layouts, densidad, tipografía, bordes, radios y componentes) se modela de forma consistente bajo el arquetipo elegido.

---

## Bloque 1: Ingeniería y Alta Densidad Técnica

### 1. DevConsole (Consola Técnica / Hacker CLI)
- **Vibe**: Estética de terminal técnica de alto rendimiento (tipo Supabase SQL, Linear CLI, Raycast CLI).
- **Tema recomendado**: `Oscuro`, `Monokai` o `One Dark Pro`.
- **Paleta y Acento**: Fondo casi total (`#0c0e14` / `#18181b`), acento verde terminal (`#10b981`) o ámbar cálido (`#f59e0b`).
- **Tipografía**: Dominancia monoespaciada: JetBrains Mono o Fira Code en toda la interfaz.
- **Bordes y Radio**: Bordes finos de 1px con contraste medio (`#27272a`), radio casi nulo (`2px` a `4px`). Cero sombras.
- **Estructura**: Barra superior ultracompacta con telemetría (rama git, latencia, usuario), panel lateral de árbol de ficheros colapsable y área central dividida en paneles de ejecución/logs.
- **Ideal para**: Herramientas DevOps, monitoreo de microservicios, paneles de bases de datos y suites de desarrollo.

### 2. Clean Nórdico (Studio / Minimalismo Escandinavo)
- **Vibe**: Claridad funcional, serenidad visual, generoso espacio en blanco y máxima legibilidad sin distracciones.
- **Tema recomendado**: `Claro` o `Nord`.
- **Paleta y Acento**: Fondo hielo o pizarra clara (`#f8fafc` / `#eceff4`), acento azul gélido (`#5e81ac` / `#38bdf8`) o índigo suave.
- **Tipografía**: Geist Sans o Inter como texto base; Geist Mono exclusivamente para cifras y rutas técnicas.
- **Bordes y Radio**: Bordes ultra-sutiles de 1px (`#e2e8f0` / `#4c566a`), esquinas amables y refinadas (`8px` en controles, `12px` en paneles).
- **Estructura**: Barra lateral izquierda fija con iconografía de trazo fino (1.5px), paneles divididos limpios, tarjetas amplias con padding generoso (24px-32px).
- **Ideal para**: Documentación técnica, suites de productividad, herramientas de diseño, dashboards de gestión y portales de usuario.

### 3. Enterprise Grid (Data Matrix / Analítica Corporativa)
- **Vibe**: Panel de alta densidad informativa para visualización masiva de datos (estilo Datadog, Grafana, Bloomberg Terminal).
- **Tema recomendado**: `Oscuro`, `One Dark Pro` o `Sistema`.
- **Paleta y Acento**: Fondo pizarra oscura (`#0f172a`), acento azul cobalto (`#2563eb`), cian (`#06b6d4`) y badges semánticos de estado.
- **Tipografía**: IBM Plex Sans para labels y encabezados; IBM Plex Mono con alineación tabular para métricas numéricas.
- **Bordes y Radio**: Bordes rectos de 1px (`#334155`), micro-radio consistente (`4px` en controles y paneles).
- **Estructura**: Rejilla modular densa (grid multi-columna), fila superior fija con KPIs y micro-sparklines, tablas de datos extensas con ordenación, paginación y filtros inline.
- **Ideal para**: Finanzas, auditorías masivas, analítica de métricas, observabilidad de infraestructura y paneles de control industrial.

### 4. Modular Dock (Studio IDE / Workbench)
- **Vibe**: Entorno de trabajo multicapa tipo IDE profesional (estilo VS Code, IntelliJ, Figma Studio).
- **Tema recomendado**: `One Dark Pro`, `Dracula` o `Monokai`.
- **Paleta y Acento**: Fondo carbón profundo (`#1e1e24`), acento púrpura neón (`#a855f7`) o azul eléctrico (`#6366f1`).
- **Tipografía**: Manrope para interfaz; Fira Code o JetBrains Mono para área de lienzo y código.
- **Bordes y Radio**: Bordes divisorios nítidos de 1px (`#2d3139`), esquinas sutiles (`4px`).
- **Estructura**: Disposición "docking" de paneles acoplables: árbol de navegación izquierdo, barra superior de pestañas de archivos abiertos, inspector de propiedades a la derecha y consola inferior colapsable con estado de compilación.
- **Ideal para**: Editores de código, modeladores de datos, suites de análisis de configuración y herramientas de administración avanzada.

### 5. Obsidian Craft (Linear Dark / Alta Gama)
- **Vibe**: Software artesanal moderno de máxima sofisticación estética (tipo Linear, Raycast, reflect.app).
- **Tema recomendado**: `Oscuro` profundo o `Dracula`.
- **Paleta y Acento**: Negro absoluto o carbón obsidiana (`#09090b` / `#121215`), bordes iluminados sutiles (`#27272a`), acento violeta eléctrico (`#c084fc`) o cian luminoso (`#22d3ee`).
- **Tipografía**: Geist Sans con micro-interletraje ajustado; Geist Mono para atajos de teclado y hashes.
- **Bordes y Radio**: Bordes con micro-resplandor interior de 1px, esquinas curvadas modernas (`8px` controles, `12px` tarjetas).
- **Estructura**: Paleta de comandos flotante (`Cmd+K`), vistas en tableros kanban interactivos, listas fluidas con badges de prioridad y selección con anillos de foco radiantes.
- **Ideal para**: Gestores de tareas técnicas, bug trackers, herramientas colaborativas de ingeniería y aplicaciones SaaS modernas.

### 6. Neo Industrial (Swiss Grid / Brutalismo Técnico)
- **Vibe**: Diseño industrial funcionalista suizo inspirado en sintetizadores hardware y paneles de ingeniería (estilo Teenage Engineering, Dieter Rams).
- **Tema recomendado**: `Gruvbox` o `Oscuro` cálido.
- **Paleta y Acento**: Fondo gris mate industrial o crema tostado (`#282828` o `#ebdbb2`), acento naranja de seguridad (`#ff5722` / `#fe8019`) y amarillo baliza (`#fabd2f`).
- **Tipografía**: Fuente grotesk condensada o DIN para títulos en mayúsculas técnicas; monoespaciada robusta para mediciones.
- **Bordes y Radio**: **Radio 0px** (esquinas vivas a 90 grados de precisión técnica), bordes visibles y marcados de 2px de alto contraste.
- **Estructura**: Cuadrícula ortogonal estricta con divisores evidentes, módulos numerados secuencialmente (`01 // SYS_CALIBRATION`, `02 // SIGNAL_ROUTE`), pulsadores táctiles tipo switch y potenciómetros analógicos.
- **Ideal para**: Interfaces de hardware/IoT, consolas de audio, simuladores, paneles de misión crítica y aplicaciones de control científico.

---

## Bloque 2: Moderno, Producto, Juvenil y Profesional

### 7. Vibrant Neo-Bank (Fintech Dinámica / Neobanco Juvenil)
- **Vibe**: Dinamismo financiero juvenil de alta fidelidad, fluido y enérgico (estilo Revolut, CashApp, Monzo).
- **Tema recomendado**: `Oscuro` profundo o `Sistema`.
- **Paleta y Acento**: Fondo pizarra oscura (`#090d16` / `#0f172a`), acentos en gradiente lima neón (`#10b981`), cian vibrante (`#06b6d4`) y morado eléctrico (`#8b5cf6`).
- **Tipografía**: Plus Jakarta Sans o General Sans; cifras monoespaciadas claras para importes monetarios.
- **Bordes y Radio**: Esquinas redondeadas amplias y orgánicas (`16px` a `20px` en tarjetas y paneles), bordes finos sutiles (`#1f2d4a`).
- **Estructura**: Arquitectura Bento Grid con widget de tarjeta virtual con degradado metálico, gráfica curva de flujo de gastos, fila de contactos rápidos circulares y feed de transacciones con avatares e iconos temáticos.
- **Ideal para**: Fintech, billeteras cripto/fiat, apps de suscripciones, micro-inversiones y dashboards de consumo personal.

### 8. Bento Modernist (SaaS Creativo / Bento Grid UI)
- **Vibe**: Estructura modular asimétrica de proporciones áureas (estilo Apple product showcase, Vercel Bento, Supabase UI).
- **Tema recomendado**: `Oscuro` grafito o `Claro` neutro.
- **Paleta y Acento**: Fondo carbón suave (`#090a0f` / `#12131a`), acento ámbar solar (`#f59e0b` / `#ea580c`) y cian cielo (`#38bdf8`).
- **Tipografía**: Inter o Satoshi con pesos equilibrados (Regular 400 y Bold 700); fragmentos de código limpios.
- **Bordes y Radio**: Esquinas generosas (`16px` a `20px`), bordes de caja nítidos (`#252736`), sin sombras pesadas (flat moderno).
- **Estructura**: Mosaico modular compuesto por un bloque protagonista "Hero" con snippets de código o previsualizaciones, micro-tarjetas de métricas de rendimiento (P99, throughput), monitores de pods de estado y lista horizontal de despliegues.
- **Ideal para**: Páginas de producto SaaS, plataformas cloud, orquestadores de flujos y herramientas para creadores/agencias.

### 9. Cyber Pop (Neo-Brutalismo Pop / Juvenil Disruptivo)
- **Vibe**: Estética retro-digital lúdica, juvenil y atrevida (estilo Gumroad, Figma Community, BeReal, fanzines tech).
- **Tema recomendado**: `Claro` de alto contraste.
- **Paleta y Acento**: Fondo amarillo canario eléctrico (`#fef08a`), tarjetas en aguamarina (`#67e8f9`), menta (`#a7f3d0`), rosa chiclet (`#fbcfe8`) y violeta (`#a855f7`).
- **Tipografía**: Space Grotesk o Clash Display en negrita extrema (900 Black) con monoespaciada para tags.
- **Bordes y Radio**: **Bordes negros gruesos de 3px**, esquinas en ángulo recto o píldoras completas (999px), **sombras proyectadas duras a 45 grados sin difuminar** (`box-shadow: 4px 4px 0px #000`).
- **Estructura**: Paneles divididos tipo viñeta con etiquetas adhesivas "stickers", botones táctiles con efecto "hundido" al pulsar, tablas con cabecera de bloque y badges tipo parche.
- **Ideal para**: Comunidades de desarrolladores jóvenes, tiendas de assets/merchandising digital, hackathons y apps creativas.

### 10. Aurora Glass (Cosmic Spatial / Modern Glassmorphism)
- **Vibe**: Interfaz etérea espacial con transparencias y vidrio esmerilado (estilo VisionOS, Arc Browser, Raycast Aurora).
- **Tema recomendado**: `Oscuro` cósmico.
- **Paleta y Acento**: Fondo negro espacial (`#030712`) con resplandores difusos en segundo plano (orbes índigo `#4f46e5`, cian `#06b6d4` y magenta), paneles con vidrio esmerilado (`rgba(255,255,255,0.06)` con `backdrop-filter: blur(24px)`), acento celeste luminoso (`#38bdf8`).
- **Tipografía**: Outfit o Sora para una apariencia futurista y altamente legible.
- **Bordes y Radio**: Bordes finos de luz blanca translúcida (`rgba(255,255,255,0.18)`), esquinas amplias (`20px` a `24px`).
- **Estructura**: Barra flotante tipo cápsula desprendida de los bordes de la pantalla, tarjetas translúcidas multicapa con sensación de flotación y elevación lumínica.
- **Ideal para**: Aplicaciones de audio/video espacial, reproductores multimedia, portales de IA generativa y experiencias inmersivas.

### 11. Corporate Luxe (Executive Clean / Consultoría & Banca Privada)
- **Vibe**: Máxima distinción corporativa, sobriedad, confianza institucional y elegancia editorial (estilo Mercury Bank, Stripe Atlas, McKinsey).
- **Tema recomendado**: `Oscuro` marino imperial o `Claro` marfil.
- **Paleta y Acento**: Fondo azul marino muy oscuro (`#080e1a` / `#0d172a`), acento oro viejo / bronce noble (`#d97706` / `#b45309`) y verde esmeralda institucional (`#10b981`).
- **Tipografía**: Cabeceras elegantes en serifa moderna (Georgia, Playfair Display o Editorial New) combinadas con sans-serif técnica sobria para el cuerpo.
- **Bordes y Radio**: Bordes milimétricos de 1px (`#1e293b`), radio pequeño y refinado (`4px` a `6px`), líneas divisorias finas.
- **Estructura**: Cabeceras solemnes con tracking generoso (espaciado entre letras), bloques de métricas financieras de gran escala (AUM, TIR, Sharpe ratio), tablas de distribución patrimonial con balances porcentuales y sellos de dictamen de auditoría.
- **Ideal para**: Banca privada, fondos de inversión, consultoría estratégica, despachos legales y plataformas de gobierno corporativo.

### 12. Playful Pastel (Gamified Learning / Educativo Juvenil)
- **Vibe**: Amigable, accesible, optimista y diseñado para reducir la fatiga cognitiva mediante gamificación (estilo Duolingo, Headspace, Notion Edu).
- **Tema recomendado**: `Claro` lavanda pastel o crema.
- **Paleta y Acento**: Fondo lavanda suave (`#f5f3ff`), tarjetas blancas puras con reborde suave (`#c4b5fd`), acentos en menta fresca (`#10b981`), naranja melocotón (`#fb923c`) y violeta brillante (`#7c3aed`).
- **Tipografía**: Tipografía redondeada y cercana: Plus Jakarta Sans, Nunito o Quicksand con gran legibilidad.
- **Bordes y Radio**: Esquinas muy redondeadas (`20px` a `24px`), **botones "chunky" 3D con relieve inferior táctil** (simulación de pulsador físico mediante sombra inferior sólida de 4px).
- **Estructura**: Tarjeta central de retos o lecciones interactivas, barra de progreso gruesa con indicadores de racha de días (streak) y gemas/puntos XP, tarjetas de selección múltiple con feedback de color instantáneo y panel lateral de ligas/misiones diarias.
- **Ideal para**: Plataformas de e-learning, apps de hábitos, entrenamiento técnico para juniors, herramientas de onboarding y salud digital.
