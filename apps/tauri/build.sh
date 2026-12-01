#!/bin/sh
# Builds the macOS Apple Silicon bundle. Kept out of the pnpm workspace on purpose:
# it needs only Rust and the Tauri CLI, not the monorepo's Node toolchain.
set -eu
cd "$(dirname "$0")"
TAURI="npx --yes @tauri-apps/cli@2.13.0"
[ -f src-tauri/icons/icon.icns ] || $TAURI icon src-tauri/icons/source.png -o src-tauri/icons
$TAURI build --target aarch64-apple-darwin --bundles app,dmg "$@"
