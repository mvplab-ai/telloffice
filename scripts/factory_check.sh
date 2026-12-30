#!/usr/bin/env bash
# Full factory suite: typecheck, test, build, site build, helper self-check, every recipe.
# PR B will add concurrent-edit, data-loss, upgrade, monkey, property and touched-recipe checks below.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
EVIDENCE="$ROOT/factory-evidence"
mkdir -p "$EVIDENCE"
LOG="$EVIDENCE/factory_check.log"
exec > >(tee "$LOG") 2>&1

echo "== typecheck"
pnpm typecheck
echo "== test"
pnpm test
echo "== build"
pnpm build
echo "== site build"
pnpm --filter @telloffice/site build

echo "== generated reference pages"
"$ROOT/apps/server/node_modules/.bin/tsx" "$ROOT/scripts/gen-reference.ts"
if ! git diff --exit-code -- docs/reference/doc-agent-tools.md docs/reference/sheet-agent-tools.md docs/reference/slides-agent-tools.md docs/reference/formula-functions.md; then
  echo "Generated reference pages do not match the code."
  exit 1
fi

echo "== helper self-check"
bash "$ROOT/scripts/verify_helpers_check.sh"

echo "== recipes"
if ! command -v node >/dev/null; then
  echo "node is required"
  exit 1
fi
# Playwright Chromium must already be installed (CI does this). Local runs can: pnpm exec playwright install chromium
TELLOFFICE_VERIFY_EVIDENCE="$EVIDENCE" TELLOFFICE_VERIFY_CLEANUP=1 \
  node "$ROOT/.cursor/skills/verify-telloffice/recipes/run.mjs"

if [[ ! -s "$EVIDENCE/recipes.json" ]]; then
  echo "No recipe results were written."
  exit 1
fi
RAN="$(node -e 'const r=require(process.argv[1]); if(!Array.isArray(r)||!r.length) process.exit(1); console.log(r.length)' "$EVIDENCE/recipes.json")"
echo "Ran $RAN recipes"

# PR B checks start here.
# - concurrent-edit and data-loss
# - upgrade from v0.2.0
# - seeded monkey breaker
# - property checks
# - mechanical touched-recipe check

echo "factory_check.sh passed"
