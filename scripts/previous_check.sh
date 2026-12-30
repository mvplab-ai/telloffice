#!/usr/bin/env bash
# On a pull request body edit, require that Typecheck, test and build already succeeded on this head SHA.
set -euo pipefail
SHA="${FACTORY_HEAD_SHA:-}"
REPO="${GITHUB_REPOSITORY:-}"
TOKEN="${GH_TOKEN:-${GITHUB_TOKEN:-}}"
if [[ -z "$SHA" || -z "$REPO" || -z "$TOKEN" ]]; then
  echo "Head SHA, repository or token is missing, so a previous check cannot be reused."
  exit 1
fi
for i in $(seq 1 60); do
  JSON="$(curl -fsS -H "Authorization: Bearer ${TOKEN}" -H "Accept: application/vnd.github+json" \
    "https://api.github.com/repos/${REPO}/commits/${SHA}/check-runs?per_page=100")"
  STATE="$(node -e '
    const runs = JSON.parse(process.argv[1]).check_runs ?? [];
    const hit = runs.find(r => r.name === "Typecheck, test and build" && r.status === "completed");
    process.stdout.write(hit ? hit.conclusion : "missing");
  ' "$JSON")"
  echo "Previous Typecheck, test and build on $SHA: $STATE"
  if [[ "$STATE" == "success" ]]; then
    exit 0
  fi
  if [[ "$STATE" != "missing" && "$STATE" != "null" ]]; then
    echo "A completed previous check on this SHA did not succeed."
    exit 1
  fi
  sleep 10
done
echo "No successful Typecheck, test and build result exists for $SHA."
exit 1
