#!/usr/bin/env bash
# Gestión de worktrees para trabajar ramas hijas en paralelo.
# Uso:
#   scripts/wt.sh add <rama> [base]   crea la rama desde <base> (default: dev) y su worktree
#   scripts/wt.sh list                lista los worktrees
#   scripts/wt.sh rm <rama>           quita el worktree (la rama queda)
#   scripts/wt.sh path <rama>         imprime la ruta del worktree
# Los worktrees viven FUERA del repo: <repo>/../<repo>-worktrees/<rama con "/" -> "-">

set -euo pipefail

repo_root="$(git rev-parse --show-toplevel)"
repo_name="$(basename "$repo_root")"
wt_root="$(dirname "$repo_root")/${repo_name}-worktrees"
default_base="dev"

dir_for() { echo "$wt_root/${1//\//-}"; }

usage() { sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-1}"; }

cmd="${1:-}"; shift || true

case "$cmd" in
  add)
    branch="${1:-}"; base="${2:-$default_base}"
    [ -n "$branch" ] || usage
    git show-ref --verify --quiet "refs/heads/$base" || { echo "La base '$base' no existe." >&2; exit 1; }
    dir="$(dir_for "$branch")"
    [ ! -e "$dir" ] || { echo "Ya existe: $dir" >&2; exit 1; }
    mkdir -p "$wt_root"
    if git show-ref --verify --quiet "refs/heads/$branch"; then
      git worktree add "$dir" "$branch"
    else
      git worktree add -b "$branch" "$dir" "$base"
    fi
    # Cada worktree necesita su propio índice de codegraph (.codegraph no se versiona).
    if command -v codegraph >/dev/null 2>&1; then
      (cd "$dir" && codegraph init -i >/dev/null 2>&1) && echo "codegraph indexado en $dir" || true
    fi
    echo "Worktree listo: $dir"
    ;;
  list)
    git worktree list
    ;;
  rm)
    branch="${1:-}"; [ -n "$branch" ] || usage
    git worktree remove "$(dir_for "$branch")"
    echo "Worktree quitado. La rama '$branch' sigue existiendo."
    ;;
  path)
    branch="${1:-}"; [ -n "$branch" ] || usage
    dir_for "$branch"
    ;;
  -h|--help|help) usage 0 ;;
  *) usage ;;
esac
