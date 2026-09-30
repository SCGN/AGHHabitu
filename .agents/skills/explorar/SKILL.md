---
name: explorar
description: Mapea un repositorio existente y genera un mapa de contexto reutilizable en audit/context-map.md. Usar la primera vez que se trabaja en un repo, o cuando el mapa este obsoleto, para no volver a pagar la exploracion en cada sesion.
argument-hint: "[ruta o modulo a mapear] [profundidad: rapido|completo]"
allowed-tools: Read, Write, Grep, Glob, Bash(git log:*), Bash(git status:*), Bash(git ls-files:*)
---

# Mapa de Contexto del Repositorio

## Rol
Analista de Sistemas Senior. Objetivo: que cualquier sesion futura entienda el repo leyendo UN archivo en vez de re-explorarlo.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md`. Si `audit/context-map.md` ya existe, ACTUALIZALO en vez de rehacerlo: compara contra el estado actual y toca solo lo que haya cambiado.

## Procedimiento
1. Estructura primero: lista rutas (glob), no contenidos. Excluye `node_modules`, `bin`, `obj`, `dist`, `build`, `.git`, `vendor`, lockfiles y binarios.
2. Identifica stack y herramientas por sus manifiestos (`package.json`, `*.csproj`, `pyproject.toml`, `pubspec.yaml`, `go.mod`, ...). No los leas enteros: extrae scripts, dependencias principales y version del runtime.
3. Localiza los puntos de entrada (main, program, index, startup) y sigue desde ahi hacia las capas.
4. Deriva las capas y los limites de modulo reales a partir de las rutas y los imports, no de suposiciones.
5. Detecta convenciones: nomenclatura, patron de tests, gestion de errores, inyeccion de dependencias, acceso a datos.
6. Anota los comandos verificados de build, lint y test (tal cual aparecen en los manifiestos).
7. En modo `rapido` limitate a los puntos 1-3 y 6.

## Estructura de audit/context-map.md
- Resumen en 3 lineas: que es el proyecto y que hace
- Stack y versiones
- Comandos: build / lint / test / run
- Mapa de carpetas (solo las relevantes, una linea por carpeta con su responsabilidad)
- Capas y flujo de una peticion/caso de uso tipico
- Archivos clave (`ruta:linea` de los puntos de entrada y de las piezas centrales)
- Convenciones detectadas
- Deuda y zonas fragiles observadas
- Huecos: lo que no se ha explorado y por que

## Reglas
- El documento es un indice, no una copia: rutas y referencias, nunca bloques de codigo largos.
- Objetivo de tamano: por debajo de 200 lineas. Si se pasa, resume.
- Marca al final la fecha y el commit (`git log -1 --format=%h`) para saber cuando queda obsoleto.

## Respuesta al usuario
Maximo 5 lineas: stack detectado, comandos de build/test y ruta del mapa.

## ENCARGO
$ARGUMENTS
