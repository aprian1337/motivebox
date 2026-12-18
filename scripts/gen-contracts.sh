#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTRACTS_DIR="$ROOT_DIR/packages/contracts"

mkdir -p "$CONTRACTS_DIR/generated" "$CONTRACTS_DIR/src"

echo "[1/3] Exporting OpenAPI 3.1 and SceneDocumentV1 JSON Schema from Rust..."
cargo run --manifest-path "$ROOT_DIR/backend/Cargo.toml" --bin export-schemas -- "$CONTRACTS_DIR/generated"

echo "[2/3] Generating TypeScript API & Scene DSL definitions..."
pnpm --dir "$CONTRACTS_DIR" run generate

echo "[3/3] Verifying TypeScript contracts..."
pnpm --dir "$CONTRACTS_DIR" run typecheck

echo "Contracts generated successfully in packages/contracts/."
