#!/bin/sh
set -eu
suffix=.crop.png
if [ "${1:-}" = --full ]; then
  suffix=.png
  shift
fi
dir=${1:?Pass an alignment evidence directory and optionally an earlier manifest.json}
sampler="${CODEX_HOME:-$HOME/.codex}/skills/find-ux-issues/scripts/patches.py"
test -f "$sampler" || { echo "Missing find-ux-issues sampler: $sampler" >&2; exit 2; }
out=$(mktemp -d "$dir/patches-XXXXXX")
if [ "$#" -eq 2 ]; then
  set -- --replay "$2"
else
  set -- --count 16
fi
for frame in "$dir"/*-*.json; do
  set -- "$@" "${frame%.json}$suffix"
done
if python3 -c 'import PIL' 2>/dev/null; then
  exec python3 "$sampler" --out "$out" "$@"
fi
exec uv run --with pillow python "$sampler" --out "$out" "$@"
