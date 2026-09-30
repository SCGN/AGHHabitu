# Reglas del Proyecto

## Arquitectura y diseno
- Sigue las mejores practicas del lenguaje/framework del proyecto.
- Respeta capas, limites de modulo y patrones ya establecidos; toda desviacion (nueva capa, dependencia o patron) se justifica explicitamente antes de aplicarla.
- Prefiere la solucion mas simple que cumpla el requisito. Sin abstracciones prematuras ni dependencias evitables.
- Cambios ortogonales van en entregas separadas; no mezcles refactor y funcionalidad nueva.

## Legibilidad
- Nombres descriptivos, funciones de responsabilidad unica y tamano reducido.
- Un programador senior sin contexto debe entender el codigo sin explicaciones adjuntas.
- Comentarios solo para el "por que", nunca para el "que".

## Operaciones sobre archivos
- **Crear**: solo dentro de la estructura acordada; si el archivo implica una carpeta nueva, declaralo.
- **Modificar**: edicion minima dirigida; no reformatees lineas ajenas al cambio.
- **Eliminar**: solo con peticion explicita, o si es un artefacto generado por el propio agente. Lista los archivos antes de borrarlos y comprueba con `grep` que no quedan referencias al nombre eliminado.
- **Mover/renombrar**: actualiza todas las referencias e imports en la misma operacion.
- Nunca toques `.env`, secretos, credenciales ni artefactos de build.

## Calidad
- Todo cambio funcional lleva su test. Todo bug corregido lleva un test que lo reproduce.
- Tras generar codigo: build + lint + tests, y corregir antes de dar por cerrado el encargo.
- Cero regresiones: `audit/qa-matrix.json` es el registro acumulativo.

## Git
- PROHIBIDO `git push`.
- `git commit` solo cuando se pida. Nunca `--no-verify` ni `--force`.
- Si el repo esta en la rama por defecto, crea rama antes de commitear.

## Estilo de respuesta
- Cortas, concretas y orientadas a la accion; diffs minimos en cambios puntuales.
- Ante varias soluciones validas, la mas clara y mantenible.
