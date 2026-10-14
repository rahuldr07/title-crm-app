#!/usr/bin/env bash
set -euo pipefail

version="2.6.0"
linux_amd64_sha256="ca69b3d3cd08f889a49dc0a383122f71cc528b83803671df5fd874d97485b108"
root="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"

if [ "${1:-}" = "--install" ]; then
  target="${2:?usage: scan.sh --install <directory>}"
  mkdir -p "$target"
  curl --fail --silent --show-error --location \
    "https://github.com/google/osv-scanner/releases/download/v${version}/osv-scanner_linux_amd64" \
    --output "$target/osv-scanner"
  echo "${linux_amd64_sha256}  $target/osv-scanner" | sha256sum --check --strict
  chmod +x "$target/osv-scanner"
  exit 0
fi

if ! command -v osv-scanner >/dev/null 2>&1; then
  echo "osv-scanner ${version} is not on PATH; run: backend/scripts/scan.sh --install <directory>" >&2
  exit 2
fi

cd "$root"
exec osv-scanner scan source \
  --config backend/osv-scanner.toml \
  --lockfile backend/uv.lock \
  --lockfile web/package-lock.json
