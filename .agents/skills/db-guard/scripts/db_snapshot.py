"""Genera audit/db-schema-snapshot.md desde el catalogo de PostgreSQL (solo lectura).

Resolucion de la cadena de conexion, sin imprimirla nunca:
  1. Variable de entorno DATABASE_URL.
  2. DATABASE_URL en .env.
  3. Infisical (Universal Auth) con las variables INFISICAL_* de .env, con o sin sufijo
     (p. ej. INFISICAL_ID_NAS): URL, ID, SECRET, PROJECT_ID, ENVIRONMENT, SECRET_PATH
     (SECRET_PATH = nombre del secreto que contiene la cadena de conexion).

Uso: python -I db_snapshot.py [--db NOMBRE] [--schemas public,app] [--tables t1,t2] [--out ruta.md] [--env .env]
Con --tables el snapshot es minimo (solo esas tablas, sin funciones): usalo siempre que la iteracion afecte a pocas tablas.
Requiere: psycopg2.
"""
import argparse
import datetime
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request


def mask_secret(value, visible=4, min_length=12):
    """4 primeros caracteres + longitud; por debajo de min_length se oculta todo."""
    value = value or ""
    return f"****({len(value)})" if len(value) < min_length else f"{value[:visible]}...({len(value)})"


def scrub(text, *secrets):
    for secret in secrets:
        if secret:
            text = text.replace(secret, mask_secret(secret))
    return text


def read_env_file(path):
    values = {}
    if not os.path.isfile(path):
        return values
    for line in open(path, encoding="utf-8"):
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip("\"'")
    return values


def infisical_value(env, name):
    for key, value in env.items():
        if re.fullmatch(rf"INFISICAL_{name}(_[A-Z0-9]+)?", key):
            return value
    return None


def http_json(url, payload=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    data = json.dumps(payload).encode() if payload else None
    return json.load(urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=15))


def url_from_infisical(env):
    parts = {n: infisical_value(env, n) for n in ("URL", "ID", "SECRET", "PROJECT_ID", "ENVIRONMENT", "SECRET_PATH")}
    if not all(parts.values()):
        return None
    base = parts["URL"].rstrip("/")
    token = http_json(
        base + "/api/v1/auth/universal-auth/login",
        {"clientId": parts["ID"], "clientSecret": parts["SECRET"]},
    )["accessToken"]
    query = urllib.parse.urlencode(
        {"workspaceId": parts["PROJECT_ID"], "environment": parts["ENVIRONMENT"], "secretPath": "/"}
    )
    secret = http_json(f"{base}/api/v3/secrets/raw/{parts['SECRET_PATH']}?{query}", token=token)
    return secret["secret"]["secretValue"]


def resolve_connection_url(env_path):
    if os.environ.get("DATABASE_URL"):
        return os.environ["DATABASE_URL"]
    env = read_env_file(env_path)
    return env.get("DATABASE_URL") or url_from_infisical(env)


QUERIES = [
    ("Tablas (esquema|tabla|filas estimadas)",
     "select n.nspname, c.relname, c.reltuples::bigint from pg_class c join pg_namespace n on n.oid=c.relnamespace "
     "where c.relkind in ('r','p') and n.nspname = any(%(s)s) and (%(t)s::text[] is null or c.relname = any(%(t)s)) order by 1,2"),
    ("Columnas (esquema.tabla|columna|tipo|nullable|default)",
     "select table_schema||'.'||table_name, column_name, format_type(a.atttypid,a.atttypmod), is_nullable, coalesce(column_default,'') "
     "from information_schema.columns ic join pg_attribute a on a.attrelid=(quote_ident(ic.table_schema)||'.'||quote_ident(ic.table_name))::regclass "
     "and a.attname=ic.column_name where table_schema = any(%(s)s) and (%(t)s::text[] is null or table_name = any(%(t)s)) order by 1, ic.ordinal_position"),
    ("Constraints (tabla|nombre|definicion)",
     "select conrelid::regclass::text, conname, pg_get_constraintdef(oid) from pg_constraint "
     "where connamespace in (select oid from pg_namespace where nspname = any(%(s)s)) and (%(t)s::text[] is null or conrelid::regclass::text = any(%(t)s) or split_part(conrelid::regclass::text, '.', 2) = any(%(t)s)) order by 1,2"),
    ("Indices (nombre|definicion)",
     "select indexname, indexdef from pg_indexes where schemaname = any(%(s)s) and (%(t)s::text[] is null or tablename = any(%(t)s)) order by tablename, indexname"),
    ("RLS (tabla|habilitada|forzada|politicas)",
     "select c.oid::regclass::text, c.relrowsecurity, c.relforcerowsecurity, "
     "coalesce((select string_agg(polname, ',') from pg_policy p where p.polrelid=c.oid),'') "
     "from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname = any(%(s)s) and (%(t)s::text[] is null or c.relname = any(%(t)s)) order by 1"),
    ("Privilegios (rol|tabla|privilegios)",
     "select grantee, table_schema||'.'||table_name, string_agg(privilege_type, ',' order by privilege_type) "
     "from information_schema.role_table_grants where table_schema = any(%(s)s) and (%(t)s::text[] is null or table_name = any(%(t)s)) group by 1,2 order by 2,1"),
    ("Funciones (nombre|security definer|config)",
     "select p.oid::regprocedure::text, p.prosecdef, coalesce(p.proconfig::text,'sin search_path') "
     "from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname = any(%(s)s) and %(t)s::text[] is null order by 1"),
    ("Extensiones (nombre|version)", "select extname, extversion from pg_extension order by 1"),
]


def git_head():
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], text=True, stderr=subprocess.DEVNULL).strip()
    except Exception:
        return "sin-git"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", help="Nombre de BD (si la cadena no lo incluye)")
    parser.add_argument("--tables", help="Solo estas tablas (lista separada por comas): snapshot minimo, ahorra tokens; omite funciones")
    parser.add_argument("--schemas", default="public", help="Lista separada por comas")
    parser.add_argument("--out", default=os.path.join("audit", "db-schema-snapshot.md"))
    parser.add_argument("--env", default=".env")
    args = parser.parse_args()

    try:
        import psycopg2
    except ImportError:
        sys.exit("Falta psycopg2: pip install psycopg2-binary")

    url = resolve_connection_url(args.env)
    if not url:
        sys.exit("Sin conexion: define DATABASE_URL o INFISICAL_* en .env")
    parsed = urllib.parse.urlparse(url)
    env_values = read_env_file(args.env)
    database = (args.db or parsed.path.lstrip("/") or os.environ.get("PGDATABASE")
                or next((env_values[k] for k in ("PGDATABASE", "DB_NAME", "DATABASE_NAME", "DATABASE_DATABASE_NAME", "DATABASE_TABLE") if env_values.get(k)), None))
    if not database:
        sys.exit("La cadena no incluye BD: usa --db")

    user = urllib.parse.unquote(parsed.username or "")
    password = urllib.parse.unquote(parsed.password or "")
    try:
        connection = psycopg2.connect(
            dbname=database, host=parsed.hostname, port=parsed.port or 5432, user=user, password=password,
            connect_timeout=10, options="-c default_transaction_read_only=on",
        )
    except psycopg2.Error as error:
        sys.exit(f"Conexion fallida ({type(error).__name__}): {scrub(str(error).strip(), password, user, url)}")
    connection.autocommit = True
    schemas = [s.strip() for s in args.schemas.split(",") if s.strip()]
    tables = [t.strip() for t in args.tables.split(",") if t.strip()] if args.tables else None
    lines = [
        f"# Snapshot de esquema — {database}",
        f"Fecha: {datetime.date.today()} | Commit: {git_head()} | Esquemas: {', '.join(schemas)} | Tablas: {', '.join(tables) if tables else 'todas'} | Fuente: catalogo (solo lectura)",
        "",
    ]
    with connection.cursor() as cursor:
        for title, sql in QUERIES:
            cursor.execute(sql, {"s": schemas, "t": tables})
            lines.append(f"## {title}")
            lines.extend("- " + " | ".join(str(v) for v in row) for row in cursor.fetchall())
            lines.append("")
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    open(args.out, "w", encoding="utf-8").write("\n".join(lines))
    print(f"snapshot: {args.out} ({database}, esquemas: {', '.join(schemas)})")


if __name__ == "__main__":
    main()
