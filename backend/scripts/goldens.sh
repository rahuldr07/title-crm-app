#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
src="${GOLDEN_SRC:-${JCODE_SCRATCH_DIR:-${TMPDIR:-/tmp}}/prototype}"
if [ ! -d "$src" ]; then
  git -C "$repo" worktree add --detach "$src" 'd941705^'
fi
if [ ! -e "$src/web/node_modules" ]; then
  (cd "$src/web" && npm ci --ignore-scripts)
fi
cd "$here/.."
TZ=UTC "$src/web/node_modules/.bin/tsx" --tsconfig "$src/web/tsconfig.app.json" scripts/export_goldens.ts
