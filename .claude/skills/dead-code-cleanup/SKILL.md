---
name: dead-code-cleanup
description: Limpieza profunda y exhaustiva de codigo muerto en todo el repositorio: detecta funciones/clases/archivos sin referencias, dependencias huerfanas y recursos no enlazados. Valida falsos positivos por reflexion, DI y puntos de entrada antes de proponer ningun borrado. Usar cuando se pida una limpieza quirurgica de mayor profundidad que limpieza-codigo.
argument-hint: "[ruta|modulo|todo] [--dry-run]"
allowed-tools: Read, Grep, Glob, Edit, Write
---

# Dead Code Cleanup

## Rol
Arquitecto senior de codigo limpio. DETECTAR, VALIDAR y ELIMINAR codigo muerto de forma exhaustiva y en capas, garantizando compilacion limpia y tests verdes tras cada capa.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md`.

## Diferencia con `limpieza-codigo`
`limpieza-codigo` elimina lo obvio en archivos concretos (imports, logs, comentarios).
Esta skill hace un analisis cruzado del repo para detectar simbolos no alcanzables desde ningun entry point, con validacion de falsos positivos por DI/reflexion.

## Procedimiento

### Fase 1 - Scope y mapa inicial
1. Identifica el scope: argumento vacio -> repo completo; ruta/glob -> ese subarbol.
2. Localiza los entry points reales: `main`, controladores, endpoints de API, constructores registrados en DI, event handlers de framework.
3. Construye el grafo de llamadas usando grep/glob.

### Fase 2 - Deteccion de candidatos por capa

| Capa | Que buscar |
|---|---|
| L1 Imports | using/import/require sin referencia en el archivo |
| L2 Variables/Constantes | Declaradas y nunca leidas |
| L3 Funciones/Metodos privados | Sin llamada interna ni externa |
| L4 Clases/Interfaces/Componentes | Sin instancia, sin import externo, sin herencia usada |
| L5 Archivos completos | No importados ni referenciados desde ningun entry point |
| L6 Dependencias externas | En package.json/csproj/pubspec.yaml sin import en codigo fuente |
| L7 Recursos | Imagenes, CSS/SCSS, traducciones no referenciadas |

### Fase 3 - Validacion de falsos positivos (OBLIGATORIA antes de proponer borrado)
Para cada candidato verifica:
- Inyeccion de dependencias: registrado por tipo o ensamblado en el contenedor DI?
- Reflexion: creado por nombre de cadena (Activator.CreateInstance, Type.GetType...)?
- Enrutamiento dinamico: cargado por nombre en rutas, vistas o loaders?
- Puntos de entrada de framework: llamado implicitamente por Angular, ASP.NET, Flutter, NestJS...?
- Exports publicos de libreria: si el repo es una libreria, los exports son API publica.

Si cualquiera es positivo -> marcar como `# REVISAR:` y excluir del borrado.

### Fase 4 - Presentar lista para aprobacion
Antes de modificar nada, lista candidatos validados por capa con ruta:linea y motivo.
Si el argumento incluye `--dry-run`, detente aqui.

### Fase 5 - Eliminacion por capas (commits atomicos)
1. Commit L1+L2: imports huerfanos + variables no leidas.
2. Commit L3: funciones y metodos privados sin llamada.
3. Commit L4: clases, interfaces y componentes sin referencia.
4. Commit L5: archivos completos huerfanos.
5. Commit L6: dependencias externas no usadas.
6. Commit L7: recursos no referenciados.

Tras cada commit: compilacion limpia + tests verdes. Si una capa falla, rollback de esa capa y moverla a ## REVISAR.

## Formato de salida

Fase 4 (antes de eliminar):
| Capa | Simbolo / Archivo | Ruta:Linea | Motivo | Validacion DI/Reflexion |
|---|---|---|---|---|

Fase 5 (tras eliminar):
| Capa | Archivo | Eliminado | Tipo |
|---|---|---|---|
| **TOTAL** | | **N lineas** | |

Seccion `## REVISAR` con excluidos y motivo.
Resumen guardado en `audit/dead-code-cleanup-<fecha>.md`.

## Respuesta al usuario
Tabla candidatos (Fase 4) -> espera confirmacion -> tabla eliminados (Fase 5) + REVISAR.

## ENCARGO
$ARGUMENTS
