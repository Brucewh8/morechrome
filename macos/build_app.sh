#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD_DIR="$ROOT_DIR/macos/build"
APP_NAME="MoreChrome.app"
APP_DIR="$BUILD_DIR/$APP_NAME"
CONTENTS_DIR="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"
LAUNCHER_BIN="$BUILD_DIR/MoreChrome"
MIN_MACOS_VERSION="${MIN_MACOS_VERSION:-13.0}"

build_launcher_for_arch() {
  local arch="$1"
  local out_bin="$2"
  local target="${arch}-apple-macos${MIN_MACOS_VERSION}"

  xcrun swiftc "$ROOT_DIR/macos/MoreChromeLauncher/main.swift" \
    -target "$target" \
    -o "$out_bin" \
    -framework Cocoa \
    -framework WebKit
}

echo "[1/5] Building frontend assets..."
cd "$ROOT_DIR/frontend"
npm run build

echo "[2/5] Compiling native macOS launcher..."
mkdir -p "$BUILD_DIR"
cd "$ROOT_DIR"
if ! xcrun --find swiftc >/dev/null 2>&1; then
  echo "error: swiftc not found. Please install Xcode Command Line Tools (xcode-select --install)." >&2
  exit 1
fi

SWIFTC_VERSION="$(xcrun swiftc --version | head -n 1)"
SWIFT_MAJOR="$(echo "$SWIFTC_VERSION" | sed -E 's/.*version ([0-9]+)\.([0-9]+).*/\1/' || true)"
SWIFT_MINOR="$(echo "$SWIFTC_VERSION" | sed -E 's/.*version ([0-9]+)\.([0-9]+).*/\2/' || true)"
if [ -z "$SWIFT_MAJOR" ] || [ -z "$SWIFT_MINOR" ]; then
  echo "error: Unable to parse swiftc version: $SWIFTC_VERSION" >&2
  exit 1
fi

if [ "$SWIFT_MAJOR" -lt 5 ] || { [ "$SWIFT_MAJOR" -eq 5 ] && [ "$SWIFT_MINOR" -lt 7 ]; }; then
  echo "error: swiftc version is too old: $SWIFTC_VERSION" >&2
  echo "error: MoreChrome native launcher requires Swift 5.7+." >&2
  echo "error: Please install full Xcode and switch developer dir:" >&2
  echo "       sudo xcode-select -s /Applications/Xcode.app/Contents/Developer" >&2
  exit 1
fi

echo "Using deployment target macOS $MIN_MACOS_VERSION"
echo "Building universal launcher (arm64 + x86_64)..."
ARM64_BIN="$BUILD_DIR/MoreChrome.arm64"
X64_BIN="$BUILD_DIR/MoreChrome.x86_64"
build_launcher_for_arch "arm64" "$ARM64_BIN"
build_launcher_for_arch "x86_64" "$X64_BIN"
lipo -create "$ARM64_BIN" "$X64_BIN" -output "$LAUNCHER_BIN"
rm -f "$ARM64_BIN" "$X64_BIN"
echo "Launcher arch: $(lipo -info "$LAUNCHER_BIN")"

echo "[3/5] Creating app bundle structure..."
rm -rf "$APP_DIR"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR"
cp "$ROOT_DIR/macos/Info.plist" "$CONTENTS_DIR/Info.plist"
cp "$LAUNCHER_BIN" "$MACOS_DIR/MoreChrome"
chmod +x "$MACOS_DIR/MoreChrome"
if [ -f "$ROOT_DIR/macos/MoreChrome.icns" ]; then
  cp "$ROOT_DIR/macos/MoreChrome.icns" "$RESOURCES_DIR/MoreChrome.icns"
else
  echo "warning: macos/MoreChrome.icns not found; app will use default icon." >&2
fi
if [ -f "$ROOT_DIR/macos/assets/menubar-logo-monochrome.png" ]; then
  cp "$ROOT_DIR/macos/assets/menubar-logo-monochrome.png" "$RESOURCES_DIR/menubar-logo-monochrome.png"
else
  echo "warning: macos/assets/menubar-logo-monochrome.png not found; falling back to SF Symbol for menu bar icon." >&2
fi

echo "[4/5] Copying backend and frontend resources..."
rsync -a --delete \
  --exclude ".DS_Store" \
  --exclude "npm-debug.log" \
  "$ROOT_DIR/backend/" "$RESOURCES_DIR/backend/"

rm -rf "$RESOURCES_DIR/frontend_dist"
mkdir -p "$RESOURCES_DIR/frontend_dist"
rsync -a --delete \
  --exclude ".DS_Store" \
  "$ROOT_DIR/frontend/dist/" "$RESOURCES_DIR/frontend_dist/"

echo "[5/5] Done"
echo "App bundle created: $APP_DIR"
echo "Run with: open \"$APP_DIR\""
