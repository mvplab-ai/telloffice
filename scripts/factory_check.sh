#!/usr/bin/env bash
# Full factory suite: typecheck, test, build, site build, helper self-check, every recipe,
# concurrent-edit, upgrade, monkey, property and touched-recipe checks.
# FACTORY_PART=unit|recipes|breakers|touched|all
# FACTORY_RECIPE_SHARD=1/4 runs one recipe shard.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
EVIDENCE="$ROOT/factory-evidence"
mkdir -p "$EVIDENCE"
LOG="$EVIDENCE/factory_check.log"
exec > >(tee "$LOG") 2>&1

PART="${FACTORY_PART:-all}"

run_unit() {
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
}

run_recipes() {
  echo "== recipes"
  if ! command -v node >/dev/null; then
    echo "node is required"
    exit 1
  fi
  TELLOFFICE_VERIFY_EVIDENCE="$EVIDENCE" TELLOFFICE_VERIFY_CLEANUP=1 \
    node "$ROOT/.cursor/skills/verify-telloffice/recipes/run.mjs"

  if [[ ! -s "$EVIDENCE/recipes.json" ]]; then
    echo "No recipe results were written."
    exit 1
  fi
  RAN="$(node -e 'const r=require(process.argv[1]); if(!Array.isArray(r)||!r.length) process.exit(1); console.log(r.length)' "$EVIDENCE/recipes.json")"
  echo "Ran $RAN recipes"
}

run_breakers() {
  echo "== helper self-check"
  bash "$ROOT/scripts/verify_helpers_check.sh"

  echo "== concurrent-edit and data-loss"
  node "$ROOT/.cursor/skills/verify-telloffice/checks/concurrent.mjs"

  echo "== upgrade from v0.2.0"
  node "$ROOT/.cursor/skills/verify-telloffice/checks/upgrade.mjs"

  echo "== seeded monkey breaker"
  node "$ROOT/.cursor/skills/verify-telloffice/checks/monkey.mjs"

  echo "== property checks"
  node "$ROOT/.cursor/skills/verify-telloffice/checks/property.mjs"
}

run_touched() {
  echo "== touched-recipe check"
  node "$ROOT/scripts/touched_recipes.mjs" --self-check
  node "$ROOT/scripts/touched_recipes.mjs"
}

case "$PART" in
  unit) run_unit ;;
  recipes) run_recipes ;;
  breakers) run_breakers ;;
  touched) run_touched ;;
  all)
    run_unit
    run_breakers
    run_recipes
    run_touched
    ;;
  *)
    echo "Unknown FACTORY_PART $PART"
    exit 1
    ;;
esac

echo "factory_check.sh passed"
