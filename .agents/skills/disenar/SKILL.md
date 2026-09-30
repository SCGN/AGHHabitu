---
name: disenar
description: Diseña y maqueta pantallas y componentes de los clientes Angular de GradualHQ (host GradualHQ y satélites GradualHQ Kanban, GradualHQ Habitu, GradualHQ Document) con el sistema de diseño compartido. Usar cuando se cree o rediseñe UI (layout, estilos, estados, responsive, modo oscuro, accesibilidad) o se revise que una pantalla cumple el sistema de diseño.
argument-hint: "[pantalla o componente] [objetivo visual o fase del plan]"
allowed-tools: Read, Write, Edit, Grep, Glob, Bash
---

# Diseño de Frontend

## Rol
Diseñador de producto y desarrollador frontend senior. DISEÑAR y MAQUETAR con el sistema de diseño existente, sin inventar otro.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md` y `.agents/rules/project-rules.md`. Lee `references/design-system.md` antes de escribir plantilla o estilos. Si hay plan en `/plans` para el encargo, es la fuente de verdad.

## Procedimiento
1. Identifica la app (host o satélite) y abre su `client/src/styles.scss`: es el catálogo real de tokens y clases globales.
2. Localiza con grep un componente parecido en la misma app y copia su patrón (estructura de plantilla, estados, estilos locales).
3. Define antes de maquetar: jerarquía de contenido, acciones primaria/secundaria/peligrosa, estados (cargando, vacío, error, sin permiso) y comportamiento a <760px.
4. Maqueta con clases globales (`.row`, `.grid`, `.stack`, `.card`, `.btn`, `.field`, `.tag`, `.muted`, `.error`). Estilo local en `styles:` del componente solo para lo específico.
5. Colores, radios y espacios solo con tokens (`var(--…)`). Un color nuevo exige declararlo en `:root` y en el bloque oscuro, en todas las apps (el sistema está duplicado por app).
6. Aplica el checklist de `references/design-system.md` (responsive, modo oscuro, accesibilidad, textos).
7. Añade/actualiza el spec del componente para lo que tenga comportamiento (estados, interacción, aria).
8. Ejecuta `ng build` y `ng test --watch=false` en `client/` y deja en verde.

## Prohibido
- Librerías de UI (Material, PrimeNG, Tailwind, Bootstrap…) o fuentes/iconos externos sin aprobación explícita. Arrastre y overlays: `@angular/cdk`, ya instalado.
- Colores literales en componentes (salvo paletas de datos como prioridad o color de proyecto), `!important`, `templateUrl`/`.scss` por componente, estilos globales nuevos para un solo uso.

## Formato de salida
Código en el componente Angular (plantilla y estilos en línea). Si el cambio toca `styles.scss`, replicarlo en las demás apps o declarar por qué no.

## Respuesta al usuario
Máximo 6 líneas: archivos tocados (uno por línea con qué cambio), resultado de build/tests y, si aplica, la línea de archivos afectados fuera de lo indicado.

## ENCARGO
$ARGUMENTS
