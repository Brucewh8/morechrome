# Apple Silicon-only macOS Packaging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `macos/build_app.sh` produce an Apple Silicon-only MoreChrome app whose native launcher contains exactly the `arm64` architecture.

**Architecture:** Compile the Swift launcher once, directly to its final path, with an explicit `arm64-apple-macos${MIN_MACOS_VERSION}` target. Inspect the compiled executable with `lipo -archs` and stop packaging unless the result is exactly `arm64`.

**Tech Stack:** Bash, Swift compiler (`xcrun swiftc`), Xcode `lipo`, Node.js test/build commands

---

### Task 1: Lock the packaging architecture with a regression test

**Files:**
- Create: `macos/test/build_app_architecture.test.sh`
- Test: `macos/test/build_app_architecture.test.sh`

- [ ] **Step 1: Write the failing source-level regression test**

```bash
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
```

- [ ] **Step 2: Run the test to verify it fails for the current Universal build**

Run: `bash macos/test/build_app_architecture.test.sh`

Expected: non-zero exit with `FAIL: expected build_app.sh to contain: TARGET="arm64-apple-macos${MIN_MACOS_VERSION}"`.

- [ ] **Step 3: Commit the failing test**

```bash
git add macos/test/build_app_architecture.test.sh
git commit -m "test: require arm64-only macOS packaging"
```

### Task 2: Compile and validate an arm64-only launcher

**Files:**
- Modify: `macos/build_app.sh`
- Test: `macos/test/build_app_architecture.test.sh`

- [ ] **Step 1: Replace the multi-architecture helper and Universal merge**

Keep `MIN_MACOS_VERSION`, then declare the target once:

```bash
MIN_MACOS_VERSION="${MIN_MACOS_VERSION:-13.0}"
TARGET="arm64-apple-macos${MIN_MACOS_VERSION}"
```

Replace both architecture builds and `lipo -create` with one compilation to the final launcher path:

```bash
echo "Using deployment target macOS $MIN_MACOS_VERSION"
echo "Building Apple Silicon launcher (arm64)..."
xcrun swiftc "$ROOT_DIR/macos/MoreChromeLauncher/main.swift" \
  -target "$TARGET" \
  -o "$LAUNCHER_BIN" \
  -framework Cocoa \
  -framework WebKit

LAUNCHER_ARCHS="$(lipo -archs "$LAUNCHER_BIN")"
if [ "$LAUNCHER_ARCHS" != "arm64" ]; then
  echo "error: Expected arm64 launcher, got: $LAUNCHER_ARCHS" >&2
  exit 1
fi
echo "Launcher arch: $LAUNCHER_ARCHS"
```

- [ ] **Step 2: Run the architecture regression test**

Run: `bash macos/test/build_app_architecture.test.sh`

Expected: exit 0 with `PASS: macOS packaging is constrained to arm64`.

- [ ] **Step 3: Check shell syntax and textual architecture references**

Run: `bash -n macos/build_app.sh macos/test/build_app_architecture.test.sh`

Expected: exit 0 with no output.

Run: `rg -n 'x86_64|universal launcher|lipo -create' macos/build_app.sh`

Expected: exit 1 with no matches.

- [ ] **Step 4: Commit the implementation**

```bash
git add macos/build_app.sh
git commit -m "build: target Apple Silicon macOS only"
```

### Task 3: Document and verify the packaged app

**Files:**
- Modify: `macos/README.md`
- Verify: `macos/build/MoreChrome.app/Contents/MacOS/MoreChrome`

- [ ] **Step 1: Document the supported architecture**

Add this sentence below the one-click packaging heading:

```markdown
打包产物仅支持 Apple Silicon（M 系列处理器，`arm64`），不支持 Intel Mac。
```

- [ ] **Step 2: Build the complete app bundle**

Run: `./macos/build_app.sh`

Expected: exit 0, `Launcher arch: arm64`, and `App bundle created:` followed by `macos/build/MoreChrome.app`.

- [ ] **Step 3: Inspect the executable in the completed bundle**

Run: `lipo -archs macos/build/MoreChrome.app/Contents/MacOS/MoreChrome`

Expected: exactly `arm64`.

Run: `file macos/build/MoreChrome.app/Contents/MacOS/MoreChrome`

Expected: a Mach-O 64-bit arm64 executable and no `x86_64` architecture.

- [ ] **Step 4: Run all focused checks again**

Run: `bash macos/test/build_app_architecture.test.sh && bash -n macos/build_app.sh macos/test/build_app_architecture.test.sh && git diff --check`

Expected: exit 0, one test PASS line, and no syntax or whitespace errors.

- [ ] **Step 5: Commit the documentation**

```bash
git add macos/README.md
git commit -m "docs: note Apple Silicon macOS requirement"
```
