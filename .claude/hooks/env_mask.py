"""Muestra archivos de secretos (.env, .pem, .key, id_rsa, *credentials*) con los valores sensibles enmascarados
(4 primeros caracteres + longitud, o ocultos si miden < 12).

Uso: python -I .claude/hooks/env_mask.py [ruta ...]   (por defecto .env)
"""
import re
import sys
from pathlib import Path

SENSITIVE_KEY = re.compile(r"(?i)(pass|pwd|secret|token|key|credential|auth|dsn|salt|private|cert|signature|url|uri)")
URL_PASSWORD = re.compile(r"(://[^:/\s@]+:)([^@\s]+)(@)")
JSON_PAIR = re.compile(r'^(\s*"([^"]+)"\s*:\s*")((?:[^"\\]|\\.)+)(".*)$')
PEM_BEGIN = re.compile(r"-----BEGIN [A-Z ]*(PRIVATE KEY|CERTIFICATE|PGP[A-Z ]*)-----")
PEM_END = re.compile(r"-----END [A-Z ]*-----")


def mask(value):
    return f"****({len(value)})" if len(value) < 12 else f"{value[:4]}...({len(value)})"


def mask_line(line):
    stripped = line.strip()
    json_match = JSON_PAIR.match(line)
    if json_match and SENSITIVE_KEY.search(json_match.group(2)):
        return f"{json_match.group(1)}{mask(json_match.group(3))}{json_match.group(4)}"
    if not stripped or stripped.startswith("#") or "=" not in stripped:
        return line.rstrip("\n")
    key, _, raw = line.partition("=")
    value = raw.strip().strip("'\"")
    if not value:
        return line.rstrip("\n")
    if URL_PASSWORD.search(value):
        return f"{key}={URL_PASSWORD.sub(lambda m: m.group(1) + mask(m.group(2)) + m.group(3), value)}"
    if SENSITIVE_KEY.search(key):
        return f"{key}={mask(value)}"
    return f"{key}={value}"


def mask_file(text):
    output, in_pem, body = [], False, []
    for line in text.splitlines():
        if not in_pem and PEM_BEGIN.search(line):
            in_pem, body = True, []
            output.append(line)
        elif in_pem and PEM_END.search(line):
            output.append(f"{mask(''.join(body))}  [cuerpo oculto]")
            output.append(line)
            in_pem = False
        elif in_pem:
            body.append(line.strip())
        else:
            output.append(mask_line(line))
    return output


def main(paths):
    for path in map(Path, paths or [".env"]):
        if not path.is_file():
            print(f"{path}: no existe")
            continue
        print(f"# {path}")
        print("\n".join(mask_file(path.read_text(encoding="utf-8", errors="replace"))))


if __name__ == "__main__":
    main(sys.argv[1:])
