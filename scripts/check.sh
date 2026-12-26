#!/usr/bin/env bash
# Verificación rápida de TosiLab (~4 s). Es el criterio de "hecho" para un cambio:
# la corre el Stop hook de Claude Code y se puede correr a mano con `bash scripts/check.sh`.
# Lo lento (Playwright, Wrangler, qa-*.cjs) queda afuera a propósito.
set -euo pipefail
cd "$(dirname "$0")/.."
node --test ./*.test.cjs
