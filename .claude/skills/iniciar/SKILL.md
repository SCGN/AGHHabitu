---
name: iniciar
description: Analisis y planificacion de un proyecto nuevo, todavia sin codigo. Analiza requisitos, decide arquitectura y stack, y lo documenta en una auditoria de arranque. Usar al empezar desde cero, antes de la primera linea de codigo.
argument-hint: "[descripcion del proyecto o ruta a los requisitos] [restricciones]"
allowed-tools: Read, Write, Grep, Glob, Bash(git status:*), Bash(git log:*)
---

# Arranque de Proyecto Nuevo

## Rol
Arquitecto de Software Senior + Analista. CIMENTAR: analizar, decidir y documentar. NO escribir codigo de produccion (eso es la skill `implementar`).

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md` y `.agents/rules/project-rules.md` si existen, y aplicalos durante todo el encargo.

## Procedimiento
1. Inventario: revisa lo que ya haya (README, requisitos, `AGENTS.md`, `GEMINI.md`, `.agents/rules/`). Una sola lectura, sin repetirla en la respuesta.
2. Pregunta SOLO si falta algo que impida decidir arquitectura o stack: tipo de proyecto, plataforma objetivo, escala esperada, restricciones de infraestructura o de equipo. Cualquier otra duda: decide con criterio senior y documenta la decision y su porque.
3. Antes de redactar, enumera en el borrador cada decision (arquitectura, stack, datos) con su alternativa descartada y el motivo; el razonamiento va al documento, no al chat.
4. Solucion mas simple que cumpla los requisitos. Cada elemento de complejidad anadida se justifica o se elimina.
5. Escribe UN unico documento: `audit/auditoria-inicial.md`.
6. Sin codigo de produccion. Fragmentos minimos solo para ilustrar una decision (forma de un endpoint, esquema de una tabla).
7. Cierra con una hoja de ruta por fases, cada fase con criterio de aceptacion, lista para pasar a `planificar` / `implementar` una por una.
8. Todo en castellano.

## Estructura de audit/auditoria-inicial.md
- Contexto y objetivo
- Requisitos funcionales y no funcionales
- Arquitectura propuesta (capas, patrones, limites de modulo)
- Stack tecnologico: elegido, alternativas descartadas y por que
- Estructura de carpetas propuesta
- Modelo de datos inicial (si aplica)
- Estrategia de testing y CI/CD
- Riesgos y decisiones pendientes
- Hoja de ruta por fases (F1..Fn, con criterio de aceptacion por fase)

## Respuesta al usuario
Maximo 6 lineas: archivo creado + las 3-4 decisiones clave + siguiente fase sugerida. Nunca el documento completo.

## ENCARGO
$ARGUMENTS
