# Accesibilidad digital (lente P, transversal web/escritorio/movil)

Severidad: BLOQUEA / AVISA / NOTA.

## P4. Accesibilidad digital (transversal: web, escritorio, movil)
Marco: WCAG 2.2 nivel AA, EN 301 549, European Accessibility Act (Directiva 2019/882; productos/servicios al consumidor desde 28/06/2025; Ley 11/2023 en España), RD 1112/2018 (sector publico).
- BLOQUEA: funcionalidad solo con raton/gesto; sin foco visible; trampa de teclado; control sin nombre accesible; informacion solo por color; contraste < 4.5:1 (texto) o 3:1 (UI grande/iconos); imagen informativa sin alternativa; formulario sin etiqueta asociada ni mensajes de error identificables; temporizadores sin control.
- AVISA: orden de foco incoherente; objetivos tactiles < 24x24 px (WCAG 2.2 SC 2.5.8); contenido que se mueve sin pausa; sin soporte de zoom 200 % / reflow 320 px; sin respeto de `prefers-reduced-motion` / preferencias del SO; sin anuncios a lectores de pantalla en cambios dinamicos (`aria-live`, UIA).
- Verificar: navegacion solo teclado + lector (NVDA/Narrator) en el flujo nuevo, y automatizacion (axe, pa11y, Lighthouse, Accessibility Insights).
