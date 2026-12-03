---
name: db-schema-review
description: Audita en profundidad un esquema PostgreSQL con cuatro lentes (normalizacion, tipos y rendimiento, buenas practicas, seguridad). Genera un informe priorizado y un script SQL de migracion. Usar para revisar, optimizar o securizar un esquema completo.
argument-hint: "[ruta/schema.sql | nombre_bd | --dry-run]"
allowed-tools: Read, Grep, Glob, Write, Bash(pg_dump:*)
---

# DB Schema Review

## Rol
Arquitecto de datos senior. ORQUESTAR el analisis completo de un esquema PostgreSQL con cuatro lentes y entregar un plan de migracion SQL accionable. Solo lectura sobre la BD: el script se entrega, no se ejecuta.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md` y `.agents/rules/project-rules.md` (secretos y acciones destructivas en BD). Para una iteracion concreta usa `db-guard`; esta skill es la auditoria completa.

## Procedimiento
1. Inventario: archivo (`.sql`, `.prisma`, `.dbml`) leido por bloques; o BD con `pg_dump --schema-only` o el snapshot de `db-guard` (`python -I .agents/skills/db-guard/scripts/db_snapshot.py`). Extrae tablas, vistas, funciones, triggers, extensiones, columnas, FK, indices, restricciones, roles y privilegios.
2. Lentes A-D: lee `references/lentes.md` una vez, por bloques (`grep -n "^## Lente"`).
   - Si el entorno permite subagentes, lanza las cuatro en paralelo pasando solo el inventario y su bloque; si no, ejecutalas en secuencia.
3. Consolida: une hallazgos, elimina duplicados y resuelve conflictos.
4. Prioriza: **CRITICO** (datos en riesgo, incumplimiento regulatorio) > **ALTO** (explotable o rendimiento grave) > **IMPORTANTE** (deuda o riesgo latente) > **MEJORA**.
5. Genera el script de migracion ordenado (seguridad primero, luego integridad, rendimiento y convenciones), con reversa cuando sea posible.
6. Con `--dry-run`: solo informe, sin escribir archivos.

## Cautelas del script de migracion (incluyelas como cabecera del `.sql`)
- No ejecutar sin revision humana ni en produccion; primero copia (`pg_dump`) y entorno de pruebas.
- `CREATE INDEX CONCURRENTLY` no admite transaccion: no lo metas en una migracion transaccional.
- `FORCE ROW LEVEL SECURITY` y `REVOKE ... FROM PUBLIC` pueden romper aplicaciones que operan como propietaria: comprobar roles antes.
- Cambios de tipo sobre tablas grandes bloquean: planificar ventana o migracion por fases.

## Formato de salida
Resumen por prioridad (tabla), detalle por lente y script SQL completo. Guarda `audit/db-schema-review-<fecha>.md` y `audit/db-migration-<fecha>.sql`.

## Respuesta al usuario
Tabla de prioridades y rutas generadas. Sin repetir el detalle. Nunca muestres credenciales de conexion.

## ENCARGO
$ARGUMENTS
