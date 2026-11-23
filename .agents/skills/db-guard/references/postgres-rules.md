# Normativa PostgreSQL — checklist por tipo de cambio

Aplica solo el bloque que corresponda a la iteracion. Severidad: BLOQUEA (no se cierra la iteracion), AVISA (se corrige o se justifica en una linea), NOTA (se anota en el informe).

## R1. Nombres y estructura (alta de tabla/columna)
- BLOQUEA: identificadores fuera de `snake_case` minuscula, con comillas dobles o palabras reservadas.
- AVISA: mezcla singular/plural respecto al patron dominante; PK distinta de `id` o `<tabla>_id` segun la convencion existente; indices sin prefijo `idx_<tabla>_<cols>`, `uq_`, `fk_`, `ck_`.
- AVISA: entidad principal sin `created_at timestamptz not null default now()` y `updated_at timestamptz` (con trigger si el repo ya los usa).
- NOTA: >20 tablas en `public` -> proponer esquemas por dominio.
- Reutiliza antes de crear: busca tabla/columna/tipo/enum equivalente ya existente.

## R2. Tipos
- BLOQUEA: dinero en `float/real/double precision` -> `numeric(p,s)`; fecha-hora en `timestamp` sin zona -> `timestamptz`; contrasenas o secretos en `text` en claro.
- AVISA: `varchar` sin limite o `char(n)` -> `text` (+ `check` si hay longitud maxima de negocio); PK `integer` en tabla de alto crecimiento -> `bigint generated always as identity`; `serial` -> `identity`; PK uuid sin `gen_random_uuid()`; estados como texto libre -> `check`/enum/tabla lookup; `json` -> `jsonb`.
- NOTA: `jsonb` como cajon de sastre de columnas que se consultan siempre -> columnas reales.

## R3. Integridad
- BLOQUEA: FK ausente en relacion obvia (`xxx_id`); FK a columna que no es PK/UNIQUE; relaciones de ciclo de vida sin `ON DELETE` decidido de forma explicita.
- BLOQUEA: columna semanticamente obligatoria sin `not null`.
- AVISA: pivote M:N sin PK compuesta o `unique` sobre las dos FK; email/estado/importe sin `check`; unicidad logica sin indice `unique`.

## R4. Indices y rendimiento
- BLOQUEA: FK sin indice en la columna referenciante (salvo que ya sea prefijo de otro indice).
- AVISA: indice duplicado o prefijo redundante; b-tree en booleano/baja cardinalidad (usar parcial); busqueda de texto sin `gin`+`pg_trgm`/`tsvector`; `select *` en codigo nuevo; N+1; paginacion con `offset` grande (usar keyset); consulta nueva sin considerar su indice.
- AVISA: en tablas con datos, `create index` sin `concurrently` (no puede ir dentro de transaccion: migracion aparte).
- NOTA: tabla temporal con >10M filas previstas -> particionado por rango.

## R5. Migraciones seguras (cambio sobre tabla existente)
- BLOQUEA: migracion destructiva (`drop`, `truncate`, `alter ... type` con reescritura, `delete` sin `where`) sin plan de reversa y sin confirmacion explicita del usuario.
- BLOQUEA: editar una migracion ya aplicada; se crea una nueva.
- AVISA: `add column ... not null` sin default en tabla con datos -> 3 pasos (nullable -> backfill por lotes -> `set not null`); `add constraint` -> `not valid` + `validate constraint` aparte; renombrar columna en uso -> expandir/contraer.
- AVISA: `lock_timeout`/`statement_timeout` ausentes en migraciones sobre tablas calientes.
- Toda migracion: versionada por la herramienta del repo (Flyway, EF, Prisma, Alembic, Knex...), con reversa en su `down` o, en SQL plano, en un bloque final `-- DOWN:` con las sentencias inversas.

## R6. Seguridad
- BLOQUEA: `grant ... to public`; rol de aplicacion con `superuser`, `bypassrls`, `createrole`, `createdb` o DDL; credenciales en codigo, migraciones o logs; `trust` en `pg_hba.conf` fuera de loopback.
- BLOQUEA: SQL construido por concatenacion/interpolacion con datos de usuario -> consultas parametrizadas (`$1`); en PL/pgSQL `format('%I','%L')`, `quote_ident`, `quote_literal` y `execute ... using`.
- BLOQUEA: tabla multi-tenant o con datos de usuario sin aislamiento: `enable` + `force row level security` con politicas, o filtro por tenant garantizado y testeado.
- BLOQUEA: `security definer` sin `set search_path = <esquema>, pg_catalog` y sin `revoke execute ... from public`.
- AVISA: PII (email, telefono, dni, nacimiento, direccion) sin clasificar ni minimizar; secretos/tokens sin hash (`argon2`/`bcrypt` en app) o cifrado (`pgcrypto`/KMS); tarjeta/CVV almacenados; sin auditoria de cambios en datos sensibles (`pgaudit` o tabla de auditoria); `sslmode` distinto de `verify-full`/`require` en cadenas de conexion; extensiones `dblink`/`postgres_fdw`/`file_fdw` sin justificar.
- AVISA: roles separados: `owner` (migraciones/DDL), `app` (DML minimo), `readonly` (reporting). `alter default privileges` para tablas futuras.
- NOTA: retencion/borrado (RGPD): soft delete + purga, `deleted_at`.

## R7. Acceso desde codigo (repositorios, ORM, queries)
- BLOQUEA: query sin parametrizar; `select` sin filtro de tenant en tabla multi-tenant.
- AVISA: transaccion sin cierre; pool sin limite; consultas dentro de bucles; sin timeout; errores SQL devueltos al cliente tal cual; modelo ORM desalineado con el esquema real (columna/tipo/nullable distintos).

## R8. Limites de esta guardia
No optimiza por gusto, no renombra lo existente fuera del alcance de la iteracion y no ejecuta DDL/DML contra una BD: solo lee. Lo detectado fuera de alcance se anota (NOTA), no se aplica.
