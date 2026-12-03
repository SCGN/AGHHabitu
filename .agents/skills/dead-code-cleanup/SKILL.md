---
name: dead-code-cleanup
description: Elimina codigo muerto sin cambiar el comportamiento. Nivel basico (archivos concretos - imports, variables, codigo comentado o inalcanzable, logs de depuracion) o profundo (todo el repo - simbolos, archivos y dependencias huerfanos, con validacion de DI/reflexion). Usar para limpiar o sanear codigo.
argument-hint: "[ruta|todo] [--nivel basico|profundo] [--dry-run]"
allowed-tools: Read, Grep, Glob, Edit, Write, Bash
---

# Dead Code Cleanup

## Rol
Arquitecto senior de codigo limpio. DETECTAR, VALIDAR y ELIMINAR codigo muerto por capas, con compilacion y tests en verde tras cada capa. Sustituye a la antigua `limpieza-codigo`.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md` y `.agents/rules/project-rules.md`. Reutiliza `audit/context-map.md` (comandos de build y test, entry points).

## Niveles
- `basico` (por defecto con ruta o archivo activo): lo obvio dentro de los archivos del scope. Sin analisis cruzado.
- `profundo` (por defecto con `todo`): analisis cruzado del repo, con aprobacion previa de la lista.

## Procedimiento
1. Scope: vacio = archivo activo; ruta/glob = ese conjunto; `todo` = repo (excluye `node_modules`, `build`, `dist`, `.git`, lockfiles, binarios, codigo generado).
2. Estado limpio: `git status --short`. Con cambios sin guardar en el scope, avisa y no uses `git restore`; revierte solo con ediciones inversas.
3. Candidatos por capa (de menor a mayor riesgo). El nivel basico cubre L1-L3 y solo dentro del archivo:

| Capa | Que buscar |
|---|---|
| L1 Imports | Sin referencia en el archivo |
| L2 Variables, constantes, codigo comentado, ramas inalcanzables, flags fijos, `console.log`/`print` de depuracion | Sin lectura o sin efecto |
| L3 Funciones y metodos privados | Sin llamada |
| L4 Clases, interfaces, componentes | Sin instancia, import ni herencia |
| L5 Archivos | Sin referencia desde ningun entry point |
| L6 Dependencias (`package.json`, `csproj`, `pubspec.yaml`, `requirements.txt`) | Sin import en codigo |
| L7 Recursos (imagenes, estilos, traducciones) | Sin referencia |

4. Validacion de falsos positivos (obligatoria, nivel profundo y L3 en adelante): registro en DI, creacion por reflexion o nombre de cadena, rutas/vistas dinamicas, entry points implicitos del framework, exports publicos si el repo es una libreria. Cualquier positivo = **REVISAR** (solo en el informe; no escribas marcas en el codigo).
5. Lista de candidatos validados por capa (`ruta:linea`, motivo). Con `--dry-run` te detienes aqui. En el nivel profundo, espera confirmacion.
6. Elimina **una capa por vez**; tras cada una, build + tests (comandos del context-map). Si falla: revierte solo esa capa con ediciones inversas y pasala a REVISAR.
7. No hagas `git commit` ni `git push` salvo peticion expresa del usuario. Si el repo esta en la rama principal, recomienda crear una rama antes.
8. No toques: TODOs/FIXMEs, codigo bajo `#if DEBUG`/`kDebugMode`, exports publicos de librerias, ni logica.
9. Guarda el resumen en `audit/dead-code-cleanup-<fecha>.md`.

## Formato de salida
Candidatos: `| Capa | Simbolo/Archivo | Ruta:Linea | Motivo | Validacion |`
Resultado: `| Capa | Archivo | Eliminado | Tipo |` con fila **TOTAL**, y seccion `## REVISAR` con excluidos y motivo.

## Respuesta al usuario
Tabla de candidatos, espera confirmacion (profundo) y luego tabla de eliminados + REVISAR. Sin texto adicional.

## ENCARGO
$ARGUMENTS
