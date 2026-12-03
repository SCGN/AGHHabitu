"""Comprobaciones previas obligatorias del modo `reemplazar` de login-menu (solo lectura, sin imprimir credenciales).

Uso: python -I preflight.py --expect-db NOMBRE --dump RUTA [--plan RUTA] [--env .env] [--allow-non-test]
Sale con 1 si alguna comprobacion falla; no ejecutes DDL ni borrados hasta que devuelva 0.
"""
import argparse
import importlib.util
import re
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

PROTECTED_BRANCHES = {"main", "master", "develop", "production", "prod"}
TEST_DB_NAME = re.compile(r"(test|prueba|dev|local|sandbox)", re.IGNORECASE)
MIN_DUMP_BYTES = 1024
MAX_DUMP_AGE_HOURS = 24


def git(*args):
    return subprocess.run(["git", *args], capture_output=True, text=True, check=False).stdout.strip()


def load_db_snapshot():
    path = Path(__file__).resolve().parents[2] / "db-guard" / "scripts" / "db_snapshot.py"
    if not path.exists():
        return None
    spec = importlib.util.spec_from_file_location("db_snapshot", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def resolved_database_name(env_path):
    module = load_db_snapshot()
    if module is None:
        return None, "falta db-guard/scripts/db_snapshot.py"
    url = module.resolve_connection_url(env_path)
    if not url:
        return None, "no se pudo resolver la conexion (DATABASE_URL o INFISICAL_* en .env)"
    name = urllib.parse.urlparse(url).path.lstrip("/")
    if not name:
        env_values = module.read_env_file(env_path)
        name = next((env_values[k] for k in ("PGDATABASE", "DB_NAME", "DATABASE_NAME", "DATABASE_DATABASE_NAME") if env_values.get(k)), "")
    return (name or None), (None if name else "la cadena no incluye nombre de BD: no se adivina")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expect-db", required=True, help="Nombre de BD que el usuario ha confirmado")
    parser.add_argument("--dump", required=True, help="Copia previa (pg_dump)")
    parser.add_argument("--plan", help="Plan aprobado (por defecto plans/*login-menu*.md)")
    parser.add_argument("--env", default=".env")
    parser.add_argument("--allow-non-test", action="store_true", help="Solo si el usuario nombro expresamente una BD que no es de pruebas")
    args = parser.parse_args()

    results = []

    def check(ok, label, detail=""):
        results.append(ok)
        print(f"OK    {label}" if ok else f"FALLO {label}{(' - ' + detail) if detail else ''}")

    branch = git("rev-parse", "--abbrev-ref", "HEAD")
    check(bool(branch) and branch not in PROTECTED_BRANCHES, "rama de trabajo", f"actual: {branch or 'desconocida'}; crea una rama nueva")
    check(git("status", "--porcelain") == "", "arbol de trabajo limpio", "guarda o descarta los cambios antes")

    dump = Path(args.dump)
    fresh = dump.is_file() and dump.stat().st_size >= MIN_DUMP_BYTES and (time.time() - dump.stat().st_mtime) < MAX_DUMP_AGE_HOURS * 3600
    check(fresh, "copia previa (pg_dump)", f"{args.dump}: debe existir, pesar >= {MIN_DUMP_BYTES} bytes y tener < {MAX_DUMP_AGE_HOURS} h")

    plan_files = [Path(args.plan)] if args.plan else sorted(Path("plans").glob("*login-menu*.md"))
    approved = any(re.search(r"(?im)^\s*[-*]?\s*estado:\s*aprobado", p.read_text(encoding="utf-8", errors="replace")) for p in plan_files if p.is_file())
    check(approved, "plan aprobado", "falta plans/*login-menu*.md con la linea 'Estado: aprobado'")

    name, error = resolved_database_name(args.env)
    check(name is not None, "BD conectada resuelta", error or "")
    if name is not None:
        check(name == args.expect_db, "BD conectada = BD confirmada", f"conectada: {name}; confirmada: {args.expect_db}")
        check(bool(TEST_DB_NAME.search(name)) or args.allow_non_test, "BD de pruebas", f"{name} no parece de pruebas; requiere orden expresa (--allow-non-test)")

    print("PREFLIGHT " + ("SUPERADO" if all(results) else "NO SUPERADO"))
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
