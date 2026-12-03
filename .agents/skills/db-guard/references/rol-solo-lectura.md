# Rol de BD de solo lectura para las guardias (db-guard y postgres-guardian)

Objetivo: que `db_snapshot.py` y el `psql` de los guardianes no puedan modificar nada aunque se equivoquen. Lo crea y ejecuta una persona con permisos de administracion, nunca el agente. Sustituye `<bd>`, `<esquema>` y la clave por valores propios y **no** pegues la clave en el chat ni en el repositorio (regla de secretos).

```sql
CREATE ROLE guardian_ro LOGIN PASSWORD '<clave-generada>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
ALTER ROLE guardian_ro SET default_transaction_read_only = on;
ALTER ROLE guardian_ro SET statement_timeout = '15s';
GRANT CONNECT ON DATABASE <bd> TO guardian_ro;
GRANT USAGE ON SCHEMA <esquema> TO guardian_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA <esquema> TO guardian_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA <esquema> GRANT SELECT ON TABLES TO guardian_ro;
```

- El rol solo necesita el catalogo (`pg_catalog`, `information_schema`) y `SELECT`; con `BYPASSRLS` desactivado respeta las politicas RLS (el snapshot lista las politicas, no los datos).
- Si el guardian no debe ver datos, concede solo `USAGE` y omite el `GRANT SELECT`: el catalogo sigue siendo legible.
- Usa ese rol en `DATABASE_URL` (o en el secreto de Infisical) para las guardias. Los scripts ya abren la conexion con `default_transaction_read_only=on`; el rol anade la barrera del servidor.
- Para `psql` directo: `PGOPTIONS="-c default_transaction_read_only=on" psql ...`.
- Rota la clave si se expone y revoca el rol al terminar el proyecto: `REASSIGN OWNED BY guardian_ro TO <propietario>; DROP OWNED BY guardian_ro; DROP ROLE guardian_ro;`.
