#!/usr/bin/env bash
# run.sh — orchestrates the k6 scenarios in the correct order.
#
# Usage:
#   ./run.sh smoke              # 01-smoke-all only
#   ./run.sh login              # 02-login (SaaS burst)
#   ./run.sh reads              # 03..08, 10 (read-only services)
#   ./run.sh reports            # 09 (low-RPS, PDF rendering)
#   ./run.sh mixed              # 11 (realistic mix)
#   ./run.sh all                # everything in order
#   ./run.sh <scenario.js>      # one specific scenario file
#
# Env:
#   BASE_URL   monolith url (default in config/env.qa.js)
#   SAAS_URL   SaaS url
#   TOKEN      pre-minted JWT — skips SaaS login
#   TENANT_ID  forced x-tenant-id header
#   GRAFANA=1  enable InfluxDB output for live Grafana dashboards

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

mkdir -p results

K6_FLAGS=()
if [[ "${GRAFANA:-0}" == "1" ]]; then
  K6_FLAGS+=( --out "influxdb=http://localhost:8086/k6" )
  echo "[run.sh] Streaming metrics to InfluxDB (Grafana: http://localhost:3001)"
fi

run_one() {
  local script="$1"
  local name; name="$(basename "$script" .js)"
  local out="results/${name}.json"
  echo
  echo "──── $script ────"
  k6 run \
    --summary-export="$out" \
    "${K6_FLAGS[@]}" \
    "$script"
  echo "[run.sh] summary -> $out"
}

case "${1:-smoke}" in
  smoke)
    run_one scenarios/01-smoke-all.js
    ;;
  login)
    run_one scenarios/02-login.js
    ;;
  reads)
    for s in scenarios/03-catalogue-reads.js \
             scenarios/04-checklist.js \
             scenarios/05-inspection.js \
             scenarios/06-task.js \
             scenarios/07-workflow.js \
             scenarios/08-schedule.js \
             scenarios/10-analytics.js; do
      run_one "$s"
    done
    ;;
  reports)
    run_one scenarios/09-reports.js
    ;;
  mixed)
    run_one scenarios/11-mixed-reads.js
    ;;
  all)
    for s in scenarios/01-smoke-all.js \
             scenarios/02-login.js \
             scenarios/03-catalogue-reads.js \
             scenarios/04-checklist.js \
             scenarios/05-inspection.js \
             scenarios/06-task.js \
             scenarios/07-workflow.js \
             scenarios/08-schedule.js \
             scenarios/09-reports.js \
             scenarios/10-analytics.js \
             scenarios/11-mixed-reads.js; do
      run_one "$s"
    done
    ;;
  *.js)
    run_one "$1"
    ;;
  *)
    echo "unknown target: $1" >&2
    echo "usage: $0 {smoke|login|reads|reports|mixed|all|<scenario.js>}" >&2
    exit 2
    ;;
esac
