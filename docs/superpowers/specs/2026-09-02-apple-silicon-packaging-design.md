# Apple Silicon-only macOS Packaging Design

## Goal

Change the native macOS packaging script so that the generated MoreChrome
launcher supports Apple Silicon (`arm64`) only. The build host may be either
Apple Silicon or Intel as long as its Swift toolchain can cross-compile the
requested target.

## Scope

- Compile `macos/MoreChromeLauncher/main.swift` directly to the final launcher
  path with the target `arm64-apple-macos${MIN_MACOS_VERSION}`.
- Remove the `x86_64` compilation, per-architecture temporary binaries, and
  universal-binary `lipo -create` step.
- Verify after compilation that the launcher contains `arm64` and does not
  contain `x86_64`.
- Document that the generated app bundle requires an Apple Silicon Mac.

Windows packaging remains unchanged. In particular, the Windows `x64` settings
in the root `package.json` are unrelated to macOS and stay in place.

## Failure Handling

The script keeps `set -euo pipefail`, so a Swift compilation or architecture
verification failure stops packaging immediately. It must not proceed to create
an app bundle from a launcher with the wrong architecture.

## Verification

Add a script-level regression test that checks the macOS packaging source:

- the Swift target is `arm64`;
- no `x86_64` or universal build remains;
- no `lipo -create` remains;
- a post-build architecture check is present.

Run the regression test first against the existing script to confirm it fails,
then update the script and rerun it. Finally run the complete macOS packaging
script and inspect the bundled executable architecture.
