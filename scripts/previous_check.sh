#!/usr/bin/env bash
# On a pull request body edit, require that the GitHub Actions CI suite already succeeded on this head SHA.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
node "$ROOT/scripts/previous_check.mjs"
