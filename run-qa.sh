#!/usr/bin/env bash
# ==============================================================================
# run-qa.sh - Ejecutor de QA del proyecto (Linux/macOS/Git Bash). Autodetecta el stack.
# Uso: ./run-qa.sh [--skip-lint] [--skip-tests] [--filter patron] [--dir ruta]
# Exit code: 0 = todo verde, 1 = algo ha fallado. Equivalente a run-qa.ps1.
# ==============================================================================
set -u

TARGET_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKIP_LINT=0
SKIP_TESTS=0
FILTER=""

while [ $# -gt 0 ]; do
  case "$1" in
    --skip-lint) SKIP_LINT=1 ;;
    --skip-tests) SKIP_TESTS=1 ;;
    --filter) FILTER="${2:-}"; shift ;;
    --dir) TARGET_DIR="${2:-$TARGET_DIR}"; shift ;;
    *) echo "Opcion desconocida: $1" >&2; exit 2 ;;
  esac
  shift
done

RESULTS=()
FAILED=0

run_step() {
  local name="$1"; shift
  echo "--- $name ---"
  if "$@"; then RESULTS+=("PASS  $name"); else RESULTS+=("FAIL  $name"); FAILED=$((FAILED + 1)); fi
}

has_file() { find "$TARGET_DIR" -maxdepth "${2:-1}" -name "$1" -type f -print -quit 2>/dev/null | grep -q .; }
npm_script() { grep -Eq "\"$1\"[[:space:]]*:" "$TARGET_DIR/package.json"; }

cd "$TARGET_DIR" || exit 1

IS_DOTNET=0; IS_NODE=0; IS_PYTHON=0; IS_FLUTTER=0; IS_GO=0; IS_SHELL=0
{ has_file '*.sln' 1 || has_file '*.csproj' 4; } && IS_DOTNET=1
[ -f package.json ] && IS_NODE=1
{ [ -f pyproject.toml ] || [ -f requirements.txt ] || has_file '*.py' 1; } && IS_PYTHON=1
[ -f pubspec.yaml ] && IS_FLUTTER=1
[ -f go.mod ] && IS_GO=1
has_file '*.sh' 3 && IS_SHELL=1

if [ $((IS_DOTNET + IS_NODE + IS_PYTHON + IS_FLUTTER + IS_GO + IS_SHELL)) -eq 0 ]; then
  echo "No se ha detectado ningun stack conocido. Edita run-qa.sh con los comandos del proyecto."
  exit 1
fi

if [ $IS_DOTNET -eq 1 ]; then
  run_step "Build (dotnet)" dotnet build --nologo -v minimal
  if [ $SKIP_TESTS -eq 0 ]; then
    if [ -n "$FILTER" ]; then run_step "Tests (dotnet)" dotnet test --nologo -v minimal --filter "$FILTER"
    else run_step "Tests (dotnet)" dotnet test --nologo -v minimal; fi
  fi
fi

if [ $IS_NODE -eq 1 ]; then
  npm_script build && run_step "Build (npm)" npm run build
  [ $SKIP_LINT -eq 0 ] && npm_script lint && run_step "Lint (npm)" npm run lint
  [ $SKIP_TESTS -eq 0 ] && npm_script test && run_step "Tests (npm)" npm test
fi

if [ $IS_PYTHON -eq 1 ]; then
  if [ $SKIP_LINT -eq 0 ]; then
    if command -v ruff >/dev/null 2>&1; then run_step "Lint (ruff)" ruff check .
    else run_step "Sintaxis (python compile)" bash -c 'find . -maxdepth 4 -name "*.py" -not -path "*/node_modules/*" -print0 | xargs -0 -r python3 -m py_compile'; fi
  fi
  if [ $SKIP_TESTS -eq 0 ] && command -v pytest >/dev/null 2>&1; then
    if [ -n "$FILTER" ]; then run_step "Tests (pytest)" pytest -q -k "$FILTER"; else run_step "Tests (pytest)" pytest -q; fi
  fi
fi

if [ $IS_FLUTTER -eq 1 ]; then
  [ $SKIP_LINT -eq 0 ] && run_step "Lint (flutter analyze)" flutter analyze
  [ $SKIP_TESTS -eq 0 ] && run_step "Tests (flutter)" flutter test
fi

if [ $IS_GO -eq 1 ]; then
  run_step "Build (go)" go build ./...
  [ $SKIP_TESTS -eq 0 ] && run_step "Tests (go)" go test ./...
fi

if [ $IS_SHELL -eq 1 ] && [ $SKIP_LINT -eq 0 ]; then
  run_step "Sintaxis (bash -n)" bash -c 'find . -maxdepth 4 -name "*.sh" -not -path "*/node_modules/*" -print0 | xargs -0 -n1 bash -n'
fi

echo
printf '%s\n' "${RESULTS[@]}"
if [ $FAILED -gt 0 ]; then echo "QA: FALLO ($FAILED pasos en rojo)"; exit 1; fi
echo "QA: EXITO"
exit 0
