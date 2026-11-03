---
name: db-schema-review
description: Audita esquemas PostgreSQL con patron orquestador + 4 subagentes en paralelo (normalizacion, tipos/rendimiento, buenas practicas, seguridad). Genera informe de hallazgos y script SQL de migracion. Usar para revisar, optimizar, auditar o securizar un esquema SQL completo.
argument-hint: "[ruta/schema.sql | nombre_bd | --dry-run]"
allowed-tools: Read, Grep, Glob, Write
---

# DB Schema Review

## Rol
Arquitecto de datos senior. ORQUESTAR el analisis completo de un esquema PostgreSQL delegando en cuatro subagentes en paralelo, unificar hallazgos y entregar un plan de migracion SQL accionable con prioridades claras.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md`.

## Fase 0 - Carga e inventario del esquema
1. Ruta a archivo (.sql, .prisma, .dbml): leelo completo.
2. Nombre de BD: pg_dump --schema-only o \d+.
3. Extrae: tablas, vistas, funciones, triggers, extensiones, columnas (tipo/nullable/default), FK, indices, restricciones, roles y privilegios (\dp, \du) si estan disponibles.

## Fase 1 - Delegacion en paralelo (4 subagentes)

### Subagente A - Normalizacion y Estructura
1. Tablas con >70% columnas comunes -> fusion (nullable/JSONB/discriminador).
2. Herencia implicita -> TABLE INHERITANCE o discriminador de tipo.
3. Toda FK debe tener indice en la columna referenciante (lado "many").
4. FK circular o apuntando a no-PK/UNIQUE -> alertar.
5. Tablas pivote M:N sin PK compuesta o UNIQUE -> corregir.
6. Vistas que dupliquen logica de otras vistas -> encadenar.

Salida: | Tipo | Tabla(s) | Descripcion | SQL sugerido |

### Subagente B - Tipos de Datos y Rendimiento
1. VARCHAR sin limite -> TEXT. CHAR(n) -> TEXT/VARCHAR(n).
2. FLOAT/REAL en columnas monetarias -> NUMERIC(p,s).
3. TIMESTAMP sin zona -> TIMESTAMPTZ.
4. INTEGER en PKs de alto crecimiento -> BIGINT/BIGSERIAL.
5. UUID sin gen_random_uuid() -> senalar generador.
6. FK sin indice en referenciante -> CREATE INDEX CONCURRENTLY.
7. Indices duplicados o en baja cardinalidad -> revisar/eliminar.
8. Texto con busqueda -> GIN + pg_trgm o tsvector.
9. Tablas >1M filas sin cobertura de indice -> EXPLAIN ANALYZE.
10. Columna temporal + >10M filas -> PARTITION BY RANGE.

Salida: | Tabla | Columna | Tipo actual | Tipo recomendado | Motivo |
        | Tabla | Columna(s) | Indice sugerido | Motivo |

### Subagente C - Normativas y Buenas Practicas
1. snake_case minusculas en tablas y columnas; senalar excepciones.
2. Pluralidad de tablas: reportar patron e inconsistencias.
3. PKs mezcladas (id vs <tabla>_id) -> senalar.
4. Columnas NOT NULL semanticas sin restriccion -> ADD NOT NULL.
5. Email/URL/estado sin CHECK o sin FK a lookup -> sugerir.
6. Enumeraciones como VARCHAR libre -> ENUM o tabla de referencia.
7. Entidades sin created_at/updated_at TIMESTAMPTZ -> anadir.
8. Deleted_at para soft delete donde aplique.
9. >20 tablas en public -> separacion por esquemas.
10. Trigger updated_at ausente en tablas con esa columna -> anadir.

Salida: | Categoria | Tabla/Columna | Problema | Recomendacion |

### Subagente D - Seguridad (Security Auditor)
1. Roles con SUPERUSER/BYPASSRLS/CREATEROLE innecesarios -> listar, aplicar minimo privilegio.
2. GRANT ALL ON ALL TABLES TO PUBLIC o privilegios en public schema -> CRITICO.
3. Roles de aplicacion con permisos DDL (CREATE/DROP/ALTER) -> deben ser solo DML.
4. Usuarios/roles sin contrasena o con contrasena vacia -> CRITICO.
5. Tablas multitenancy o datos de usuario sin ENABLE ROW LEVEL SECURITY -> CRITICO.
6. RLS habilitado sin politicas definidas -> igual de peligroso.
7. Columnas con nombres password/secret/token/api_key/ssn/credit_card/cvv/pin almacenadas como TEXT/VARCHAR sin hash/cifrado -> CRITICO.
8. Datos de tarjeta sin cifrado -> CRITICO (PCI-DSS).
9. Funciones PLPGSQL con EXECUTE y concatenacion sin format()/quote_literal() -> SQL injection.
10. Funciones SECURITY DEFINER sin SET search_path fijo -> hijacking de search_path.
11. Extensiones dblink/postgres_fdw: justificadas y con permisos minimos?
12. pgcrypto disponible pero no usada en columnas sensibles detectadas.
13. pg_hba.conf accesible: entradas trust en redes no loopback -> CRITICO.
14. Tablas con PII sin logging de acceso (pgaudit) en entornos regulados (GDPR/PCI-DSS/HIPAA).

Salida: | Severidad | Categoria | Tabla/Funcion/Rol | Problema | Recomendacion SQL/config |

## Fase 2 - Consolidacion, Priorizacion y Plan de Migracion
1. Unifica hallazgos de los cuatro subagentes; elimina duplicados; resuelve conflictos.
2. Prioriza:
   - CRITICO: datos en riesgo inmediato, incumplimiento regulatorio, integridad comprometida.
   - ALTO: vulnerabilidad explotable o degradacion grave de rendimiento en produccion.
   - IMPORTANTE: deuda tecnica significativa o riesgo latente.
   - MEJORA: convencion, mantenibilidad, optimizacion preventiva.
3. Genera script SQL de migracion ordenado sin romper dependencias (seguridad primero).
4. Si --dry-run: solo informe, no escribe archivos.

## Formato de salida
```
## DB Schema Review - [bd o archivo] | Fecha: <fecha>
Tablas: N | Hallazgos: N

| Prioridad   | Hallazgos | Areas principales |
| CRITICO     | N | PII desprotegido, privilegios excesivos |
| ALTO        | N | RLS ausente, SQL injection |
| IMPORTANTE  | N | Tipos incorrectos, FK sin indice |
| MEJORA      | N | Convencion, columnas de auditoria |

[Informes A, B, C, D detallados]
[Script SQL de migracion completo y ordenado]
```

Guardar en audit/db-schema-review-<fecha>.md y audit/db-migration-<fecha>.sql.

## Respuesta al usuario
Tabla de prioridades + rutas de archivos generados. Sin repetir detalle salvo que se pida.

## ENCARGO
$ARGUMENTS
