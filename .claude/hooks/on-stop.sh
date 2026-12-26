#!/usr/bin/env bash
# Stop hook de TosiLab: al terminar un turno, si hay cambios de código, corre scripts/check.sh.
# Códigos de salida (contrato de Claude Code):
#   0 -> Claude puede terminar.
#   2 -> falló el check: Claude lee stderr y sigue trabajando para arreglarlo.
# Cualquier otro código haría que Claude termine sin reintentar, por eso no se usa.
set -u
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0

payload="$(cat)"
session="$(jq -r '.session_id // "sin-sesion"' <<< "$payload" 2>/dev/null || echo sin-sesion)"
counter="${TMPDIR:-/tmp}/tosilab-stop-${session}"

# Solo verifica si hay cambios en archivos versionados o código nuevo sin versionar.
# Un turno de pura conversación no paga los tests.
if git diff --quiet HEAD -- 2>/dev/null \
   && [ -z "$(git ls-files --others --exclude-standard -- '*.js' '*.cjs' '*.mjs' '*.html' '*.css' 2>/dev/null)" ]; then
  exit 0
fi

if output="$(bash scripts/check.sh 2>&1)"; then
  rm -f "$counter"
  exit 0
fi

# Tope de 3 reintentos por sesión: un check que no se puede arreglar no bloquea la sesión.
fails=$(( $(cat "$counter" 2>/dev/null || echo 0) + 1 ))
echo "$fails" > "$counter"
if [ "$fails" -gt 3 ]; then
  echo "on-stop: scripts/check.sh sigue fallando tras 3 intentos; se deja terminar. Correlo a mano antes de commitear." >&2
  exit 0
fi

{
  echo "scripts/check.sh falló (intento $fails de 3). Arreglá el fallo antes de terminar:"
  printf '%s\n' "$output" | grep -E '✖|not ok|Error|assert|fail ' | head -40
  echo "(salida completa: bash scripts/check.sh)"
} >&2
exit 2
