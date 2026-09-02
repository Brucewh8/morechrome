#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BUILD_SCRIPT="$ROOT_DIR/macos/build_app.sh"

assert_contains() {
  local expected="$1"
  grep -Fq -- "$expected" "$BUILD_SCRIPT" || {
    echo "FAIL: expected build_app.sh to contain: $expected" >&2
    return 1
  }
}

assert_not_contains() {
  local unexpected="$1"
  if grep -Fq -- "$unexpected" "$BUILD_SCRIPT"; then
    echo "FAIL: build_app.sh must not contain: $unexpected" >&2
    return 1
  fi
}

assert_contains 'TARGET="arm64-apple-macos${MIN_MACOS_VERSION}"'
assert_contains 'LAUNCHER_ARCHS="$(lipo -archs "$LAUNCHER_BIN")"'
assert_contains 'if [ "$LAUNCHER_ARCHS" != "arm64" ]; then'
assert_not_contains 'x86_64'
assert_not_contains 'universal launcher'
assert_not_contains 'lipo -create'

echo "PASS: macOS packaging is constrained to arm64"
