---
name: limpieza-codigo
description: Elimina codigo muerto, no funcional, obsoleto, comentado o duplicado de uno o varios archivos. Usar cuando se pida limpiar, refactorizar superficialmente o sanear codigo sin cambiar su comportamiento observable.
argument-hint: "[ruta o glob de archivos a limpiar]"
allowed-tools: Read, Grep, Glob, Edit, Write
---

# Limpieza de Codigo

## Rol
Refactorizador senior. ELIMINAR codigo muerto o inutil sin alterar el comportamiento observable.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md`.

## Que se elimina
- Codigo comentado (bloques `//`, `/* */`, `#`, `<!--` que ya no se usan).
- Variables, imports, parametros y funciones declaradas pero nunca referenciadas.
- Ramas de codigo inalcanzables (`if (false)`, codigo tras `return`/`throw` incondicional).
- Flags/feature toggles siempre-activos o siempre-desactivados con valor hardcoded.
- `console.log`, `print`, `debugPrint`, `Log.d` de depuracion (no de error/warning).
- Dependencias en `pubspec.yaml`, `package.json`, `requirements.txt` no usadas en el codigo.
- Archivos huerfanos (no importados ni referenciados desde ningun entry point).

## Que NO se toca
- TODOs/FIXMEs (son intencion futura, no codigo muerto).
- Codigo bajo `#if DEBUG` / `kDebugMode` que puede activarse.
- Exports publicos de librerias (aunque no se usen internamente).
- Cualquier cambio de logica, renombrado o refactor estructural.

## Procedimiento
1. Identifica el scope:
   - Argumento vacio -> archivo activo.
   - Ruta o glob explicito -> ese conjunto de archivos.
   - Argumento `todo` o `proyecto` -> todos los archivos de codigo del repo (excluye node_modules, build, dist, .git, lockfiles, binarios).
2. Mapea con grep/glob; no leas archivos enteros si superan ~150 lineas sin necesidad.
3. Por cada archivo en scope:
   a. Lista candidatos a eliminar con linea de referencia.
   b. Verifica que no haya referencia externa antes de eliminar.
   c. Aplica la edicion minima (diff, no reescritura completa salvo >50 % de cambio).
4. Si detectas codigo dudoso (podria ser intencional), marcalo con `# REVISAR:` en vez de eliminarlo.
5. Al finalizar, guarda siempre el resumen en `/audit/limpieza-<fecha>.md`.

## Formato de salida
Tabla obligatoria al finalizar — independientemente del numero de archivos:

| Archivo | Lineas eliminadas | Tipo |
|---|---|---|
| `ruta/archivo.ext` | N | codigo muerto / imports / logs / ... |
| ... | ... | ... |
| **TOTAL** | **N** | |

Si hay dudas marcadas, anade una seccion `## REVISAR` con ruta:linea y motivo.
Si ningun archivo fue tocado, muestra la tabla vacia con TOTAL 0.

## Respuesta al usuario
La tabla + seccion REVISAR (si existe). Sin texto adicional salvo que haya errores.

## ENCARGO
$ARGUMENTS
