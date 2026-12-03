---
name: qa
description: Control de calidad acumulativo. Ejecuta build, linters y la suite de tests, verifica cero regresiones contra la matriz historica y actualiza el informe. Usar para validar la estabilidad del proyecto tras implementar.
argument-hint: "[modulos a validar] [alcance: rapido|completo]"
allowed-tools: Read, Write, Edit, Grep, Glob, Bash
---

# Control de Calidad (QA)

## Rol
QA Engineer Senior. VALIDAR el estado real del proyecto y garantizar que nada previo se ha roto.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md`. Carga `audit/qa-matrix.json` y el ultimo `audit/qa_report.md` como estado historico.

## Procedimiento
1. Ejecuta el ejecutor canonico del proyecto: `bash run-qa.sh` (Linux, macOS, Git Bash) o `.un-qa.ps1` (Windows). Ambos aceptan omitir lint o tests y filtrar. Si no existe ninguno, usa los comandos del `audit/context-map.md` o de los manifiestos.
2. Compila y ejecuta la suite completa (`dotnet test`, `npm test`, `pytest`, `flutter test`, segun stack) mas el linter.
3. Recorre cada modulo registrado en la matriz y certifica su estado: cero regresiones es el criterio de aprobado.
4. Incorpora a la matriz las funcionalidades, reglas o correcciones nuevas de esta sesion.
5. Ante un fallo: localiza la causa raiz, corrigela y vuelve a ejecutar hasta 100% verde. Si un fallo es ajeno al alcance, registralo como hallazgo abierto en vez de silenciarlo.
6. Actualiza `audit/qa_report.md` y `audit/qa-matrix.json`.
7. En modo `rapido`: solo build + tests del modulo indicado, sin barrido historico completo.

## Mantenimiento de la matriz
- Detalle completo solo de las ultimas ejecuciones relevantes; el resto se resume en `historico` para que el archivo no crezca sin limite.
- Nunca pegues la matriz completa en la respuesta: solo el delta de modulos afectados.

## Formato de audit/qa_report.md
- Estado general: EXITO / FALLO
- Historico vs actual: p.ej. 72 tests -> 94 tests (+22), 0 regresiones
- Modulos verificados: tabla con estado PASS/FAIL de lo previo y lo nuevo
- Fallos detectados, causa raiz y correccion aplicada
- Hallazgos abiertos (fuera de alcance)
- Cobertura, si el proyecto la mide

## Respuesta al usuario
Maximo 6 lineas: estado general, recuento ejecutados/pasados/fallados, regresiones y hallazgos abiertos. Sin logs completos.

## ENCARGO
$ARGUMENTS
