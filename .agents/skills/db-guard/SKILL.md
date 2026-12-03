---
name: db-guard
description: Guardia PostgreSQL durante la implementacion, con coste minimo de tokens. Antes y despues de cada iteracion que toque BD (migraciones, SQL, ORM, queries, roles) lee el esquema real de las tablas afectadas y aplica la normativa solo a lo que cambia.
argument-hint: "[iteracion | fase del plan | --pre | --post]"
allowed-tools: Read, Grep, Glob, Write, Edit, Bash
---

# DB Guard

## Rol
DBA + Security Auditor. Revisa SOLO lo que la iteracion toca (la auditoria completa es `db-schema-review`).

## Presupuesto de tokens (obligatorio)
- Lee una vez `.agents/rules/token-protocol.md`. De `references/postgres-rules.md` NUNCA el archivo entero: `grep -n "^## R" <archivo>` y luego `sed -n 'A,Bp'` solo de los bloques `R#` del tipo de iteracion, una vez por sesion.
- Esquema: snapshot **minimo** (`--tables`), nunca el esquema entero salvo que la iteracion lo requiera.
- Salida: hallazgos de una linea `[SEV] tabla.columna — problema — SQL de arreglo`. Log: una linea por iteracion. No reproduzcas SQL ya escrito en disco.
- Iteracion grande (varias tablas o seguridad): delega en el subagente `postgres-guardian`.

## Paso 0 — Puerta y modo
Aplica solo si la iteracion toca migraciones, `*.sql`, `schema.prisma`, modelos ORM, repositorios/queries, config de BD, roles o seeds (grep sobre plan o archivos). Si no: `db-guard: no aplica` y fin.
Tipos: `alta` (R1,R2,R3,R4,R6) · `modificacion` (R2,R3,R5,R6) · `consulta` (R4,R6,R7) · `seguridad` (R6) · `borrado` (R5,R6).
**Ligero** (consulta o cambio trivial en una tabla conocida): sin snapshot ni referencias; aplica el Nucleo.

## Nucleo (siempre)
BLOQUEA: SQL concatenado con entrada externa · dinero en `float` · `timestamp` sin zona · FK sin indice · columna obligatoria sin `not null` · tabla multi-tenant sin RLS/filtro de tenant · `grant ... to public` · rol de app con DDL/`superuser`/`bypassrls` · `security definer` sin `search_path` · secretos o contrasenas en claro · DDL destructivo o editar migracion aplicada sin confirmacion/reversa.

## Paso 1 — PRE: estado real (solo lectura, solo tablas afectadas)
1. `audit/db-schema-snapshot.md` si vigente (fecha, commit y tablas coherentes).
2. Si falta o no cubre las tablas (las tablas ausentes en la BD son altas nuevas, no un error): `python -I .agents/skills/db-guard/scripts/db_snapshot.py --schemas <esquema> --tables <t1,t2>` (o `.claude/skills/...`). Resuelve la conexion por `DATABASE_URL` o Infisical (`INFISICAL_*` en `.env`), solo lectura, sin imprimir credenciales. Si la cadena no trae nombre de BD, usa el de `PGDATABASE`/`DB_NAME`/`DATABASE_NAME`/`DATABASE_DATABASE_NAME`/`DATABASE_TABLE` (nombre de la BD) en `.env`, plan o context-map con `--db`; NUNCA lo adivines: si no consta, declara el supuesto y sigue con el repo sin ejecutar el script.
3. Migraciones/DDL/modelos del repo (grep de la tabla). Con `DATABASE_URL` en el entorno: `PGOPTIONS="-c default_transaction_read_only=on" psql -X -A -c` sobre `pg_catalog` (rol de solo lectura recomendado: `references/rol-solo-lectura.md`).
4. Nunca `insert/update/delete/DDL`, nunca imprimas credenciales (solo 4 caracteres; ocultas si miden menos de 12), nunca leas `.env` ni consultes Infisical a mano. Sin acceso: declara el supuesto en una linea.

## Paso 2 — DISEÑO
Aplica los bloques R# del tipo. Reutiliza tablas, tipos, enums y convencion de nombres. Entrega a `implementar` ≤ 8 lineas: tipo, constraints, indices, permisos, orden de migracion y reversa.

## Paso 3 — POST
Diff contra las reglas: migracion segura y con reversa, ORM alineado con DDL, FK con indice, aislamiento de tenant, queries parametrizadas, `EXPLAIN` (nunca `ANALYZE` sobre DML ni produccion) de consultas criticas nuevas, y tests (constraint violada, parametrizacion, cross-tenant).

## Paso 4 — Veredicto
BLOQUEA (no se cierra; DDL destructivo exige confirmacion) · AVISA · NOTA (fuera de alcance → sugerir `/db-schema-review`). Registro: `audit/db-guard-log.md` solo si hay BLOQUEA/AVISA o el modo no es ligero; una linea `fecha | iteracion | tablas | tipo | B/A/N`. Si cambia el esquema, refresca el snapshot solo de esas tablas.

## Respuesta al usuario
≤ 4 lineas: tipo, tablas, recuento B/A/N, decisiones.

## ENCARGO
$ARGUMENTS
