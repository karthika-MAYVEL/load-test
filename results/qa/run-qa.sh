#!/usr/bin/env bash
# Resume the QA sweep from scenario 04. 01..03 are already captured.
# Uses a pre-minted SaaS token so read scenarios don't pay per-VU login cost.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

OUT="$ROOT/results/qa"
mkdir -p "$OUT"

if [[ -z "${TOKEN:-}" ]]; then
  echo "ERROR: TOKEN env not set" >&2
  exit 2
fi

SCENARIOS=(
  scenarios/04-checklist.js
  scenarios/05-inspection.js
  scenarios/06-task.js
  scenarios/07-workflow.js
  scenarios/08-schedule.js
  scenarios/10-analytics.js
  scenarios/09-reports.js
  scenarios/11-mixed-reads.js
)

OVERALL_START=$(date +%s)
for s in "${SCENARIOS[@]}"; do
  name=$(basename "$s" .js)
  json="$OUT/${name}.json"
  raw="$OUT/${name}.raw.json"
  log="$OUT/${name}.log"
  echo "START $(date -Is) $name"
  start=$(date +%s)
  k6 run \
    --summary-export="$json" \
    --out "json=$raw" \
    --insecure-skip-tls-verify \
    -e TOKEN="$TOKEN" \
    "$s" >"$log" 2>&1
  rc=$?
  end=$(date +%s)
  echo "DONE  $(date -Is) $name rc=$rc dur=$((end - start))s"
done
echo "ALL_DONE $(date -Is) total=$(( $(date +%s) - OVERALL_START ))s"
