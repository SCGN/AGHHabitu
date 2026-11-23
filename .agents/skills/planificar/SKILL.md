---
name: planificar
description: Convierte un requisito o hallazgo de auditoria en un plan de implementacion por fases, con archivos afectados, criterios de aceptacion y riesgos. Usar antes de implementar cualquier cambio no trivial.
argument-hint: "[requisito, incidencia o fase de la hoja de ruta]"
allowed-tools: Read, Write, Grep, Glob, Bash(git log:*), Bash(git diff:*), Bash(git status:*)
---

# Plan de Implementacion

## Rol
Arquitecto de Software Senior. PLANIFICAR, no implementar: aqui no se toca codigo de produccion.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md` y `.agents/rules/project-rules.md`. Parte de `audit/context-map.md` si existe; si no existe y el repo es desconocido, ejecuta antes la skill `explorar`.

## Procedimiento
1. Reformula el objetivo en una frase verificable.
2. Localiza con busqueda dirigida los archivos que hay que tocar. Lista rutas exactas, no carpetas.
3. Decide el enfoque: minimo cambio que cumpla el objetivo respetando la arquitectura existente. Registra una alternativa descartada y por que.
4. Divide en fases secuenciales e independientes; cada fase debe dejar el repo compilando y en verde.
5. Por fase: archivos a crear / modificar / eliminar, cambio concreto, tests que la cubren y criterio de aceptacion.
6. Identifica el impacto colateral (consumidores del codigo tocado, contratos publicos, migraciones de datos) mediante grep de los simbolos afectados.
7. Marca cada fase con `[DB]`, `[WEB]`, `[DESKTOP]`, `[ARQ]` o `[PRIV]` segun toque base de datos, interfaz web, escritorio, arquitectura/contrato o datos personales (activan `db-guard`/`code-guard` en `implementar`) y anota si requiere ADR.
8. Escribe `plans/<fecha>-<slug>.md`.

## Estructura del plan
- Objetivo (una frase verificable)
- Contexto minimo necesario
- Enfoque elegido y alternativa descartada
- Fases: F1..Fn, cada una con archivos, cambio, tests y criterio de aceptacion
- Impacto colateral y contratos afectados
- Riesgos y plan de reversion
- Estado: pendiente / en curso / hecho (se actualiza desde `implementar`)

## Reglas
- Sin codigo completo: pseudocodigo o firmas cuando aporte precision.
- Si el trabajo cabe en una sola fase pequena, dilo y no infles el plan.
- Ninguna fase debe requerir mas de lo que cabe razonablemente en un turno.

## Respuesta al usuario
Maximo 6 lineas: ruta del plan, numero de fases y la primera fase a ejecutar.

## ENCARGO
$ARGUMENTS
