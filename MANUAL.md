# Seyo Load Test — Manual Run Procedure

A linear, copy-paste runbook for executing the k6 load suite by hand against
the QA monolith. Follow the steps in order — each one assumes the previous
succeeded. Total wall-clock time for the full sweep: ~45 minutes.

> **Defaults:** target is `https://qa-monolith.seyo.ai`, SaaS auth is
> `https://qa-backup-api.seyo.ai`, AI is `https://qa-ai.seyo.ai`
> (see [config/env.qa.js](config/env.qa.js)).

---

## Step 0 — One-time setup

Skip this section if k6 and docker are already installed.

### 0.1 Install k6

```bash
curl -fsSL https://dl.k6.io/key.gpg | sudo gpg --dearmor -o /usr/share/keyrings/k6.gpg
echo "deb [signed-by=/usr/share/keyrings/k6.gpg] https://dl.k6.io/deb stable main" \
  | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update && sudo apt-get install -y k6
```

### 0.2 Verify the toolchain

```bash
k6 version            # must print a version
docker --version      # required only if you want Grafana
docker compose version
```

### 0.3 Install Node deps (only needed for the JWT minter in step 2B)

```bash
cd /home/tempuser/Documents/Projects/seyo/load-test
npm install
```

---

## Step 1 — Verify the target is reachable

Do this before every run — a 404/connection-refused here turns every
subsequent number into noise.

```bash
curl -s -o /dev/null -w "health=%{http_code}\n" https://qa-monolith.seyo.ai/health
curl -s -o /dev/null -w "saas =%{http_code}\n" https://qa-backup-api.seyo.ai/
curl -s -o /dev/null -w "ai   =%{http_code}\n" https://qa-ai.seyo.ai/
```

Expected: `health=200`. SaaS and AI may return `200`, `301`, or `404` on `/`
— that is fine, you only need TCP+TLS to work.

If you are pointing at a different environment, export it now:

```bash
export BASE_URL=http://192.168.0.130:3000        # monolith
export SAAS_URL=http://192.168.0.130:4000        # SaaS auth
export AI_URL=http://192.168.0.130:5000          # AI
```

---

## Step 2 — Pick an auth strategy

You need exactly one of 2A or 2B before any authenticated scenario will work.

### Strategy 2A — SaaS login per VU (real user flow)

Inspect [data/users.json](data/users.json) — it must contain at least one
account on the target tenant with a real password (no `REPLACE_ME`).

```bash
cat data/users.json | jq '.[].email'
```

No env vars to set. Auth happens automatically inside each VU via
[lib/auth.js](lib/auth.js). Use this when you are deliberately testing the
SaaS login path.

> ⚠️ SaaS login was measured at p95 ≈ 17 s in earlier runs. Keep VU count
> below 50 with this strategy or the warm-up tax will dominate your numbers.

### Strategy 2B — Pre-minted JWT (recommended for monolith-only runs)

Mint a token once and export it. Every scenario picks it up automatically and
skips SaaS entirely.

```bash
cd /home/tempuser/Documents/Projects/seyo/load-test
export TOKEN=$(node -e "
  const jwt = require('jsonwebtoken');
  console.log(jwt.sign(
    { userId: '000000000000000000000001',
      tenantId: 'loadtest',
      email:    'loadtest@seyo.ai',
      roles:    ['admin'] },
    process.env.JWT_SECRET || 'I3ryNEFTYrjvDyh3I3ryNEFTYrjvDyh3I3ryNEFTYrjvDyh3',
    { expiresIn: '7d' }
  ));
")
echo "TOKEN length: ${#TOKEN}"
```

**Verify the token before running any scenario** — a bad `JWT_SECRET` gives
fast 401s that look like good latency:

```bash
curl -s -o /dev/null -w "tags=%{http_code}\n" \
     -H "Authorization: Bearer $TOKEN" \
     https://qa-monolith.seyo.ai/api/v1/tags
```

Expected: `tags=200`. If you see `401`, the secret is wrong — fix it before
proceeding. Optionally pin the tenant:

```bash
export TENANT_ID=loadtest
```

---

## Step 3 — (Optional) Start the Grafana stack

Skip this if you only need the per-scenario summary JSON.

```bash
cd /home/tempuser/Documents/Projects/seyo/load-test
docker compose up -d
docker compose ps              # both containers should be "running"
```

Open http://localhost:3001 (admin / admin) → **Dashboards → Seyo Load Test
(k6)**. Set refresh to **5s** and time range to **Last 15 minutes**.

To stream metrics into it, prefix any `run.sh` invocation with `GRAFANA=1`
(see Step 4) or pass `--out influxdb=http://localhost:8086/k6` to a bare
`k6 run`.

---

## Step 4 — Run the scenarios

Each scenario uses the same VU ramp by default:

```
30s ramp 0  → 20 VUs
1m  ramp 20 → 50 VUs
2m  hold 50 VUs
30s ramp 50 → 0
```

~4 min per scenario. Run them in this order so regressions are easy to
isolate. Each step writes its summary to `results/<scenario>.json`.

| # | Scenario                 | Proves                                    | Expected p95 |
|---|--------------------------|-------------------------------------------|--------------|
| 1 | `01-smoke-all.js`        | service is up, all modules mounted        | < 100 ms     |
| 2 | `02-login.js`            | SaaS login burst (skip if using TOKEN)    | < 1.5 s      |
| 3 | `03-catalogue-reads.js`  | small list endpoints are cheap            | < 200 ms     |
| 4 | `04-checklist.js`        | checklist tree reads stay fast            | < 500 ms     |
| 5 | `08-schedule.js`         | per-tenant Mongo pool behaves             | < 800 ms     |
| 6 | `05-inspection.js`       | largest read surface holds                | < 800 ms     |
| 7 | `06-task.js`             | task aggregates hold                      | < 1.5 s      |
| 8 | `07-workflow.js`         | v1 + v2 listing-details OK                | < 1.5 s      |
| 9 | `10-analytics.js`        | aggregates on populated data              | < 2.5 s      |
| 10| `09-reports.js`          | Chromium PDF render under low concurrency | < 5 s        |
| 11| `11-mixed-reads.js`      | 100 concurrent users hold together        | < 1.5 s      |

### 4.1 Smoke (no auth needed)

```bash
./run.sh smoke
```

Watch the console — every line should show `status=200`. If anything is
non-200, stop and investigate before running anything else.

### 4.2 SaaS login burst (only if using Strategy 2A)

```bash
./run.sh login
```

Skip this entirely if you are using a pre-minted TOKEN (Strategy 2B).

### 4.3 Catalogue + service reads (steps 3–8 + 10)

```bash
./run.sh reads                      # uses $TOKEN if exported
# or with live Grafana streaming:
GRAFANA=1 ./run.sh reads
```

Runs `03-catalogue-reads`, `04-checklist`, `05-inspection`, `06-task`,
`07-workflow`, `08-schedule`, `10-analytics` back-to-back.

### 4.4 Reports (low-RPS PDF rendering)

```bash
./run.sh reports
```

Run this in **isolation** — it shells out to Chromium and will distort any
other panel sharing the same window.

### 4.5 Realistic mixed user-mix

```bash
./run.sh mixed
```

100 concurrent VUs cycling through a representative endpoint mix. This is
the "single number to compare across builds" run.

### 4.6 Single scenario, ad-hoc

```bash
./run.sh scenarios/05-inspection.js

# or bypassing run.sh, with full control:
k6 run --summary-export=results/05-inspection.json \
       -e TOKEN="$TOKEN" \
       scenarios/05-inspection.js
```

### 4.7 Everything end-to-end

```bash
GRAFANA=1 ./run.sh all              # ~45 min
```

---

## Step 5 — Capture per-endpoint timings

The summary JSON gives you aggregate p95 only. For a per-endpoint table,
re-run the scenario with `--out json=...` and post-process:

```bash
k6 run --out json=results/05-inspection.raw.json scenarios/05-inspection.js

jq -r '
  select(.type=="Point" and .metric=="http_req_duration")
  | "\(.data.tags.method // "GET") \(.data.tags.name // .data.tags.url) \(.data.value)"
' results/05-inspection.raw.json \
| awk '{
    k=$1" "$2; n[k]++; s[k]+=$3; if($3>mx[k]) mx[k]=$3
  }
  END {
    for (k in n) printf "%-50s count=%-6d avg=%7.1fms max=%7.1fms\n",
        k, n[k], s[k]/n[k], mx[k]
  }' | sort
```

If Grafana is up, the same data is in the **"Last p95 per endpoint"** table
panel on the dashboard.

---

## Step 6 — Record the run

For each scenario, capture the following into a per-run folder
(`results/<YYYY-MM-DD>-<scenario>/`):

| Field            | Where to get it                                              |
|------------------|--------------------------------------------------------------|
| Scenario         | filename                                                     |
| Build / SHA      | `cd ../backend/seyo-services && git rev-parse --short HEAD`  |
| Max VUs          | summary JSON → `metrics.vus_max.value`                       |
| RPS (avg/peak)   | summary JSON → `metrics.http_reqs.rate` + Grafana peak       |
| Error rate       | summary JSON → `metrics.http_req_failed.rate`                |
| p50 / p95 / p99  | summary JSON → `metrics.http_req_duration.{med,p(95),p(99)}` |
| Per-endpoint p95 | Step 5 output                                                |
| Server CPU / RSS | `top -b -n N -d 5 -p $(pidof node)` on the monolith host     |

Quick extraction from a summary file:

```bash
jq '{
  vus_max:    .metrics.vus_max.value,
  rps:        .metrics.http_reqs.rate,
  error_rate: .metrics.http_req_failed.rate,
  p50:        .metrics.http_req_duration["med"],
  p95:        .metrics.http_req_duration["p(95)"],
  p99:        .metrics.http_req_duration["p(99)"]
}' results/05-inspection.json
```

---

## Step 7 — Teardown

```bash
docker compose down          # stop Grafana + InfluxDB, keep volumes
docker compose down -v       # also wipe metric history (only if you want a clean slate)
unset TOKEN TENANT_ID BASE_URL SAAS_URL AI_URL
```

---

## Troubleshooting

| Symptom                                       | Likely cause                                                     | Fix                                                                       |
|-----------------------------------------------|------------------------------------------------------------------|---------------------------------------------------------------------------|
| All authenticated calls return `401` fast     | `JWT_SECRET` mismatch between minter and monolith                | Re-export `JWT_SECRET` to match the monolith, re-mint TOKEN, retry Step 2 |
| Step 1 health check times out                 | Monolith down or wrong `BASE_URL`                                | Verify with `curl` directly; fix `BASE_URL` env var                       |
| Login scenario p95 > 15 s                     | Known SaaS warm-up tax — not a regression                        | Use Strategy 2B; skip `./run.sh login`                                    |
| Empty `results/*.json`                        | k6 crashed before finishing                                      | Re-run with the bare `k6 run …` command from §4.6 to see the stack trace  |
| Grafana panels stay empty                     | `GRAFANA=1` not set OR InfluxDB container not running            | `docker compose ps`; re-run with `GRAFANA=1`                              |
| Reports scenario tanks every other number     | Chromium running alongside other scenarios                       | Run `./run.sh reports` in isolation; never include in mixed runs          |
| List endpoints return in 2 ms                 | Empty collections — not real-world                               | Seed several thousand rows per collection before drawing conclusions      |
| Numbers shift between identical runs          | Cold pino logger / TLS handshake / Mongo cache                   | Always run smoke first; discard the first run after a server restart      |

---

## Quick reference — full happy path

```bash
# one-time
sudo apt-get install -y k6
cd /home/tempuser/Documents/Projects/seyo/load-test && npm install

# every run
curl -s -o /dev/null -w "%{http_code}\n" https://qa-monolith.seyo.ai/health   # expect 200
export TOKEN=$(node -e "const jwt=require('jsonwebtoken');console.log(jwt.sign({userId:'000000000000000000000001',tenantId:'loadtest',email:'loadtest@seyo.ai',roles:['admin']},process.env.JWT_SECRET||'I3ryNEFTYrjvDyh3I3ryNEFTYrjvDyh3I3ryNEFTYrjvDyh3',{expiresIn:'7d'}));")
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $TOKEN" https://qa-monolith.seyo.ai/api/v1/tags   # expect 200

docker compose up -d                              # optional: live Grafana
./run.sh smoke                                    # step 1
GRAFANA=1 ./run.sh reads                          # steps 3–8 + 10
./run.sh reports                                  # step 10 (isolated)
GRAFANA=1 ./run.sh mixed                          # step 11
docker compose down                               # teardown
```
