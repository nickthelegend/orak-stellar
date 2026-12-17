#!/usr/bin/env bash
# Orak Stellar day-1 gate: build the gate contract as Wasm, then run the
# accept/reject and cost tests against spikes/vectors. Builds stay on the SSD.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
export CARGO_TARGET_DIR="$here/../target"
cd "$here"
# soroban-sdk 30 refuses plain cargo for Wasm; stellar-cli 30+ builds it.
CARGO_BUILD_JOBS=2 stellar contract build --manifest-path "$here/Cargo.toml"
ls -l "$CARGO_TARGET_DIR/wasm32v1-none/release/orak_mldsa_gate.wasm"
cargo test -j 2 -- --nocapture --test-threads 1 "$@"
