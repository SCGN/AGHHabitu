"""Guardia de secretos y de comandos peligrosos para Claude Code y CI (sin dependencias).

Modos:
  --hook   Hook PreToolUse (JSON por stdin). Bloquea (exit 2) escribir secretos en archivos, leer .env o
           claves por shell y `git push`; pide confirmacion (`ask`) ante `psql -c` con SQL que modifica.
  --scan   Escanea archivos versionados (o los pasados como argumentos). Exit 1 si encuentra secretos.

Nunca imprime un secreto completo: solo tipo, ubicacion y los 4 primeros caracteres (u oculto si mide < 12).
Silenciar un falso positivo en una linea: anade el texto `secret-guard: allow` en esa linea.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

PLACEHOLDER = re.compile(
    r"(<[^>]+>|\{[^}]*\}|\$\{?\w+|%\w+%|\*{3,}|x{4,}|changeme|example|ejemplo|placeholder|tu[_-]|your[_-]|"
    r"usuario|user(name)?\b|clave|contrasena|password|passwd|secret|token|dummy|fake|redacted|\.\.\.)",
    re.IGNORECASE,
)

PATTERNS = [
    ("clave privada", re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----")),
    ("AWS access key", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("GitHub token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b")),
    ("Slack token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")),
    ("clave API (sk-)", re.compile(r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}\b")),
    ("JWT", re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b")),
    ("cadena de conexion con clave", re.compile(r"\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp)://[^:/\s'\"@]+:([^@\s'\"]{6,})@")),
    ("asignacion de secreto", re.compile(
        r"(?i)\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|private[_-]?key)\w*\s*[:=]\s*['\"]([^'\"\s]{12,})['\"]")),
]
ENV_READERS = re.compile(
    r"(?i)\b(?:cat|type|more|less|head|tail|grep|rg|sed|awk|findstr|get-content|select-string|gc|bat)\b[^|;&\n]*"
    r"(?:\.env(?!\.example|\.sample|\.template)\b|\.pem\b|id_rsa\b|credentials)")
SECRET_FILE = re.compile(r"(?i)^(\.env(\..+)?|.+\.(pem|key)|id_rsa.*|.*credentials.*)$")
MUTATING_SQL =re.compile(r"(?i)\b(?:insert\s+into|update\s+\w+\s+set|delete\s+from|drop\s+|alter\s+|truncate\s+|grant\s+|revoke\s+|create\s+)")
SKIP_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".ico", ".zip", ".pdf", ".woff", ".woff2", ".ttf", ".lock", ".pyc", ".bak"}
SELF = Path(__file__).name


def mask(value):
    return f"****({len(value)})" if len(value) < 12 else f"{value[:4]}...({len(value)})"


def find_secrets(text, docs=False):
    """Devuelve (linea, tipo, valor_enmascarado). En documentacion (docs=True) se omite la heuristica de asignaciones."""
    found = []
    for number, line in enumerate(text.splitlines(), 1):
        if "secret-guard: allow" in line:
            continue
        for kind, pattern in PATTERNS:
            if docs and kind == "asignacion de secreto":
                continue
            match = pattern.search(line)
            if not match:
                continue
            value = match.group(1) if match.groups() else match.group(0)
            if kind in ("cadena de conexion con clave", "asignacion de secreto") and PLACEHOLDER.search(value):
                continue
            found.append((number, kind, mask(value)))
    return found


def deny(message):
    print(message, file=sys.stderr)
    sys.exit(2)


def ask(reason):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "ask", "permissionDecisionReason": reason}}))
    sys.exit(0)


def written_text(tool_input):
    parts = [tool_input.get("content"), tool_input.get("new_string")]
    parts += [edit.get("new_string") for edit in tool_input.get("edits", []) if isinstance(edit, dict)]
    return "\n".join(part for part in parts if isinstance(part, str))


def strip_heredocs(command):
    """Quita el cuerpo de los heredocs (texto que se escribe, no comandos que se ejecutan)."""
    return re.sub(r"(?s)<<-?\s*['\"]?(\w+)['\"]?[^\n]*\n.*?\n\s*\1(?=\n|$)", "<<heredoc", command)


def run_hook():
    try:
        event = json.load(sys.stdin)
    except json.JSONDecodeError:
        sys.exit(0)
    tool, tool_input = event.get("tool_name", ""), event.get("tool_input", {}) or {}
    if tool in ("Write", "Edit", "MultiEdit"):
        if Path(str(tool_input.get("file_path", ""))).name == SELF:
            sys.exit(0)
        if SECRET_FILE.search(Path(str(tool_input.get("file_path", ""))).name):
            sys.exit(0)
        hits = find_secrets(written_text(tool_input))
        if hits:
            lines = "; ".join(f"linea {n} {kind} {value}" for n, kind, value in hits[:5])
            deny(f"secret-guard: la escritura contiene secretos ({lines}). Usa una variable de entorno o un gestor de secretos; "
                 "si es un falso positivo, anade 'secret-guard: allow' en esa linea.")
    elif tool == "Bash":
        command = strip_heredocs(str(tool_input.get("command", "")))
        if re.search(r"(?m)(?:^|[;&|(])\s*git\s+push\b", command):
            deny("secret-guard: `git push` esta prohibido para el agente (regla del proyecto).")
        if ENV_READERS.search(command):
            deny("secret-guard: no se leen `.env`, claves ni credenciales por shell. Usa `python -I .claude/hooks/env_mask.py [ruta]` (valores enmascarados) o Read/Edit/Write.")
        if re.search(r"\bpsql\b", command) and MUTATING_SQL.search(command):
            ask("El comando psql parece modificar datos o esquema. Confirma base, copia previa y que es el entorno de pruebas.")
    sys.exit(0)


def tracked_files():
    root = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True, check=True).stdout.strip()
    names = subprocess.run(["git", "ls-files", "-z"], capture_output=True, check=True, cwd=root).stdout.decode("utf-8", "replace").split("\0")
    return [Path(root) / name for name in names if name]


def run_scan(arguments):
    files = [Path(a) for a in arguments] if arguments else tracked_files()
    total = 0
    for path in files:
        if path.suffix.lower() in SKIP_SUFFIXES or path.name == SELF or not path.is_file() or path.stat().st_size > 1_000_000:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        for number, kind, value in find_secrets(text, docs=path.suffix.lower() in (".md", ".txt")):
            print(f"{path.as_posix()}:{number}: {kind} {value}")
            total += 1
    print(f"secret-guard: {total} posible(s) secreto(s) en {len(files)} archivo(s)")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    if "--hook" in sys.argv:
        run_hook()
    elif "--scan" in sys.argv:
        run_scan([a for a in sys.argv[1:] if not a.startswith("--")])
    else:
        sys.exit(__doc__)
