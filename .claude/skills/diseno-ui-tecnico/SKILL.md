---
name: diseno-ui-tecnico
description: Guia de diseno para interfaces (Flutter, React, Angular, HTML) con 12 arquetipos, tokens semanticos y 8 temas. Usar al crear o redisenar pantallas, componentes o apps; en cambios menores sobre una UI existente aplica el modo ligero. Responde en espanol.
argument-hint: "[pantalla o componente] [arquetipo opcional] [--ligero]"
allowed-tools: Read, Grep, Glob, Write, Edit
---

# Diseño UI: minimalista y técnico, con temas y arquetipos

Toda la UI se construye sobre un **arquetipo base**, **tokens semánticos** (nunca colores sueltos) y un **selector de tema** de 8 opciones. Responde y documenta en español.

## Modo (decídelo primero)
- **Ligero**: cambio menor sobre una UI que ya tiene arquetipo y tokens (ajustar un componente, añadir un campo, corregir estados). Localiza el arquetipo y los tokens existentes con grep, reutilízalos, **no cargues referencias** y aplica solo "Evitar" y "Calidad mínima".
- **Completo**: pantalla, app o rediseño nuevos, o sin arquetipo declarado.

## Flujo (modo completo)
1. Elige un arquetipo según la naturaleza y el público (tabla siguiente).
2. Lee de `references/arquetipos.md` **solo el bloque del arquetipo elegido** (`grep -n "^### "` y lectura por rango).
3. Lee `references/temas.md` (paletas y mapeo a tokens) y la referencia del stack: `references/flutter.md` o `references/web.md`. Una vez por sesión.
4. Antes de escribir código, declara en una línea: arquetipo, tema por defecto, pareja tipográfica y acento.
5. Construye solo con tokens y las reglas del arquetipo. Cero hex en widgets o componentes.
6. Revisa "Evitar" y "Calidad mínima" antes de entregar.

## Arquetipos (especificaciones completas en `references/arquetipos.md`; vistas previas en `references/assets/`)

| # | Arquetipo | Uso ideal |
|---|---|---|
| 1 | DevConsole (consola técnica) | DevOps, terminales, paneles de base de datos, CLI |
| 2 | Clean Nórdico (minimalismo escandinavo) | Documentación técnica, productividad, portales de usuario |
| 3 | Enterprise Grid (analítica corporativa) | Finanzas, observabilidad, auditoría, monitoreo industrial |
| 4 | Modular Dock (workbench tipo IDE) | Editores de código/datos, modeladores, inspectores |
| 5 | Obsidian Craft (software artesanal oscuro) | SaaS modernos, bug trackers, plataformas colaborativas |
| 6 | Neo Industrial (suizo funcional, radio 0) | IoT, consolas de audio, simuladores, sistemas científicos |
| 7 | Vibrant Neo-Bank (fintech dinámica) | Fintech, billeteras, suscripciones, finanzas personales |
| 8 | Bento Modernist (mosaico modular) | Páginas de producto SaaS, plataformas cloud, herramientas de creadores |
| 9 | Cyber Pop (neo-brutalismo pop) | Comunidades tech jóvenes, hackathons, plataformas creativas |
| 10 | Aurora Glass (espacial, vidrio esmerilado) | Audio/vídeo espacial, reproductores, portales de IA |
| 11 | Corporate Luxe (ejecutivo sobrio) | Banca privada, fondos, consultoría, gobierno corporativo |
| 12 | Playful Pastel (gamificación educativa) | E-learning, formación de juniors, hábitos, onboarding |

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
