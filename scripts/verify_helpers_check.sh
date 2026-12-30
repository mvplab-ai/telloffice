#!/usr/bin/env bash
# Prove launch, doctor, drive and cleanup. Evidence stays. Names stay unique in the same second.
# Cleanup stops only the recorded PID. The port is free afterwards.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
CTRL="$ROOT/.cursor/skills/verify-telloffice/helpers/control.mjs"
BASE="$ROOT/factory-evidence/helpers-check"
rm -rf "$BASE"
mkdir -p "$BASE/a" "$BASE/b"
cleanup_instances() {
  TELLOFFICE_VERIFY_EVIDENCE="$BASE/a" TELLOFFICE_VERIFY_STATE="$BASE/a/state.json" node "$CTRL" cleanup >/dev/null 2>&1 || true
  TELLOFFICE_VERIFY_EVIDENCE="$BASE/b" TELLOFFICE_VERIFY_STATE="$BASE/b/state.json" node "$CTRL" cleanup >/dev/null 2>&1 || true
  if [[ -n "${DECOY:-}" ]]; then kill "$DECOY" 2>/dev/null || true; fi
}
trap cleanup_instances EXIT

id1="$(node "$CTRL" id)"
id2="$(node "$CTRL" id)"
if [[ "$id1" == "$id2" ]]; then
  echo "Helper ids collided in the same second: $id1"
  exit 1
fi

# A decoy process that cleanup must not kill.
sleep 120 &
DECOY=$!

export TELLOFFICE_VERIFY_EVIDENCE="$BASE/a"
export TELLOFFICE_VERIFY_STATE="$BASE/a/state.json"
node "$CTRL" launch
node "$CTRL" doctor
PID_A="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).pid)' "$BASE/a/state.json")"
PORT_A="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).port)' "$BASE/a/state.json")"
DATA_A="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).dataDir)' "$BASE/a/state.json")"

export TELLOFFICE_VERIFY_EVIDENCE="$BASE/b"
export TELLOFFICE_VERIFY_STATE="$BASE/b/state.json"
node "$CTRL" launch
ID_A="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).id)' "$BASE/a/state.json")"
ID_B="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).id)' "$BASE/b/state.json")"
if [[ "$ID_A" == "$ID_B" ]]; then
  echo "Launch ids collided: $ID_A"
  exit 1
fi
node "$CTRL" doctor

export TELLOFFICE_VERIFY_EVIDENCE="$BASE/a"
export TELLOFFICE_VERIFY_STATE="$BASE/a/state.json"
node "$CTRL" drive models --record
test -f "$BASE/a/models.png"
test -f "$BASE/a/models.webm"

node "$CTRL" cleanup
if kill -0 "$PID_A" 2>/dev/null; then
  echo "Recorded PID $PID_A is still running after cleanup"
  exit 1
fi
if curl -fsS "http://127.0.0.1:${PORT_A}/api/health" >/dev/null 2>&1; then
  echo "Port $PORT_A still answers after cleanup"
  exit 1
fi
if [[ -d "$DATA_A" ]]; then
  echo "Temp data folder $DATA_A still exists"
  exit 1
fi
test -f "$BASE/a/models.png"
test -f "$BASE/a/models.webm"
if ! kill -0 "$DECOY" 2>/dev/null; then
  echo "Cleanup killed a process that was not the recorded PID"
  exit 1
fi

export TELLOFFICE_VERIFY_EVIDENCE="$BASE/b"
export TELLOFFICE_VERIFY_STATE="$BASE/b/state.json"
node "$CTRL" cleanup
kill "$DECOY" 2>/dev/null || true
wait "$DECOY" 2>/dev/null || true
echo "verify_helpers_check.sh passed"
