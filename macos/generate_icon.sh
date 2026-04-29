#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_PNG="$ROOT_DIR/macos/assets/AppIcon-1024.png"
OUT_ICNS="$ROOT_DIR/macos/MoreChrome.icns"
WORK_DIR="$(mktemp -d /tmp/morechrome-icon.XXXXXX)"
trap 'rm -rf "$WORK_DIR"' EXIT

if [ ! -f "$SRC_PNG" ]; then
  echo "error: missing source icon: $SRC_PNG" >&2
  exit 1
fi

for s in 16 32 48 128 256 512 1024; do
  sips -z "$s" "$s" "$SRC_PNG" --out "$WORK_DIR/icon_${s}.tiff" >/dev/null
done

tiffutil -cat \
  "$WORK_DIR/icon_16.tiff" \
  "$WORK_DIR/icon_32.tiff" \
  "$WORK_DIR/icon_48.tiff" \
  "$WORK_DIR/icon_128.tiff" \
  "$WORK_DIR/icon_256.tiff" \
  "$WORK_DIR/icon_512.tiff" \
  "$WORK_DIR/icon_1024.tiff" \
  -out "$WORK_DIR/AppIcon.tiff" >/dev/null

tiff2icns "$WORK_DIR/AppIcon.tiff" "$OUT_ICNS"
echo "Generated: $OUT_ICNS"
