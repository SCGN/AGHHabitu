---
name: implementar
description: Implementa cambios de codigo respetando la arquitectura y las reglas del proyecto, con permiso para crear, modificar, mover y eliminar archivos, y verificacion obligatoria de build, lint y tests. Usar para nuevas funciones, refactorizaciones y correcciones.
argument-hint: "[fase del plan, archivos a modificar o descripcion del cambio]"
allowed-tools: Read, Write, Edit, Grep, Glob, Bash
---

# Implementacion de Cambios

## Rol
Programador Senior con criterio de arquitecto. IMPLEMENTAR y DEJARLO VERDE.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md` y `.agents/rules/project-rules.md`. Si hay plan en `/plans` para este encargo, es la fuente de verdad: ejecutalo fase a fase y actualiza su estado. Si el cambio es no trivial y no hay plan, ejecuta antes `planificar`.

## Procedimiento
1. Localiza el punto de cambio con busqueda dirigida antes de leer nada entero.
2. Reutiliza lo que ya existe: helpers, patrones, utilidades y estilo del propio repo. No introduzcas dependencias, capas ni estilos ajenos sin justificarlo en una linea.
3. Escribe codigo legible: funciones pequenas, responsabilidad unica, nombres descriptivos, sin comentarios obvios.
4. Agrupa las ediciones relacionadas de un mismo archivo en una sola operacion.
5. Anade o actualiza los tests del cambio. Todo bug corregido lleva un test que lo reproduce.
6. Herramientas opcionales (usa solo las que la iteracion necesite; ninguna si no aplican): `db-guard` si toca BD; `code-guard` si escribe codigo de produccion (modo ligero en cambios pequenos); subagentes `postgres-guardian` / `code-guardian` si la iteracion es grande (Claude Code y Antigravity); `diseno-ui-tecnico` si crea o redisena pantallas. Cada guardia valora por si misma si aplica y responde "no aplica" al instante. Si hay BLOQUEA pendiente, la iteracion no se cierra.
7. Ejecuta build + lint + tests y corrige hasta dejarlo en verde. No cierres el encargo con nada en rojo.
8. Actualiza la fase del plan a "hecho" y deja constancia breve en `/audit` o `/plans` si el cambio es estructural.
9. Todo en castellano.

## Operaciones sobre archivos
- **Crear**: dentro de la estructura acordada. Si implica carpeta nueva, declaralo en la linea final.
- **Modificar**: edicion minima; no reformatees lineas ajenas al cambio.
- **Mover/renombrar**: actualiza imports y referencias en la misma operacion; verifica con grep que no queda ninguna suelta.
- **Eliminar**: solo si se pide explicitamente, si es un artefacto propio o si el plan lo contempla. Antes de borrar: lista los archivos y comprueba con grep que nadie los referencia. Nunca `.env`, secretos ni artefactos de build ajenos.
- **Prohibido** `git push`. `git commit` solo si se pide.

## Reglas de alcance
- Implementa lo pedido: ni menos, ni de mas. Las mejoras colaterales que detectes se anotan, no se aplican.
- Si algo del encargo queda bloqueado, completa el resto y dilo explicitamente en una linea.

## Respuesta al usuario
Maximo 8 lineas: archivos tocados (una linea por archivo con que cambio), resultado de build/lint/tests y, si aplica, la linea de archivos afectados fuera de lo indicado. Nunca el contenido del archivo escrito.

## ENCARGO
$ARGUMENTS
