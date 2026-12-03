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

## Secretos
- Contrasenas, claves, tokens, cadenas de conexion con credenciales, cookies de sesion y claves privadas **nunca se muestran completos**: ni en el chat, ni en informes de `/audit` o `/plans`, ni en logs, diffs o mensajes de commit.
- Formato: los **4 primeros caracteres** + `...` + longitud, p. ej. `ghp_...(40)`. Si miden **menos de 12 caracteres**, solo `****(n)`.
- Para localizar un secreto: `archivo:linea` y nombre de la variable, nunca el valor. Un secreto que llego al repositorio se considera comprometido: recomienda rotarlo.
- Los scripts imprimen valores sensibles solo con enmascarado; el codigo que generes redacta en logs los campos `password`, `token`, `authorization`, `cookie`, `secret` y `key`.
- Excepcion: un flujo de producto que deba entregar un secreto al propio usuario (p. ej. el generador de contrasenas) lo muestra completo solo a ese usuario y nunca lo registra.

## Base de datos: acciones destructivas
- Solo en la base de pruebas que el usuario nombre; en cualquier otra, genera la migracion pero no la ejecutes.
- Antes: copia (`pg_dump`) restaurable y rama nueva. Nunca edites una migracion ya aplicada; toda migracion lleva `up` y `down`.
- Renombra a `_legacy_*` antes de borrar; el `DROP` va en una migracion posterior y nunca con `CASCADE` sin listar lo que arrastra.
- Antes de ejecutar muestra la lista exacta de tablas y filas afectadas y el nombre real de la BD, y espera confirmacion expresa a esa lista.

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
