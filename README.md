# Seyo Load Tests — k6 + Grafana

End-to-end load testing for the **seyo-monolith** Fastify service (and the
adjacent SaaS / AI services), with live metrics in Grafana via InfluxDB.

```
load-test/
├── config/env.qa.js             # service URLs + endpoint catalogue
├── lib/auth.js               # login + per-VU token cache
├── lib/checks.js             # threshold presets
├── data/users.json           # test accounts
├── scenarios/                # one file per service group
│   ├── 01-smoke-all.js          health + every */version (no auth)
│   ├── 02-login.js              SaaS login burst
│   ├── 03-catalogue-reads.js    tags / responseType / *status / role
│   ├── 04-checklist.js          checklist list + library + detail
│   ├── 05-inspection.js         inspection list + status + detail
│   ├── 06-task.js               task list + ageing + today / overdue
│   ├── 07-workflow.js           workflow v1 + v2 lists + listing-details
│   ├── 08-schedule.js           schedule + calendar + recurring
│   ├── 09-reports.js            reports dashboard (slow — PDF/Chromium)
│   ├── 10-analytics.js          analytics + dashboard + visualization
│   └── 11-mixed-reads.js        realistic user-mix read scenario
├── grafana/                  # auto-provisioned Grafana dashboard
├── docker-compose.yml        # InfluxDB + Grafana stack
├── run.sh                    # orchestrator
├── results/                  # k6 summary-export JSON per run
└── smoke.js                  # legacy single-endpoint smoke (kept for compat)
```

The full endpoint catalogue (284 endpoints across 35 modules) is documented at
[../backend/seyo-services/LOAD_TESTING.md](../backend/seyo-services/LOAD_TESTING.md).
`config/env.qa.js` mirrors the prefixes used there.

---

## 1. Prerequisites

```bash
# k6 CLI
curl -fsSL https://dl.k6.io/key.gpg | sudo gpg --dearmor -o /usr/share/keyrings/k6.gpg
echo "deb [signed-by=/usr/share/keyrings/k6.gpg] https://dl.k6.io/deb stable main" \
  | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update && sudo apt-get install -y k6

# docker (for Grafana + InfluxDB stack)
docker --version
docker compose version
```

Confirm the seyo-monolith is reachable:

```bash
curl http://192.168.0.130:3000/health
```

If you're running it locally instead:

```bash
cd ../backend/seyo-services && npm install && npm start
# then in load-test/:
export BASE_URL=http://localhost:3000
```

---

## 2. Start the Grafana stack (optional but recommended)

```bash
cd /home/tempuser/Documents/Projects/seyo/load-test
docker compose up -d
```

- **Grafana:** http://localhost:3001 (admin / admin)
- **Dashboard:** "Seyo Load Test (k6)" — auto-provisioned from
  [grafana/dashboards/seyo-loadtest.json](grafana/dashboards/seyo-loadtest.json)
- **InfluxDB:** http://localhost:8086 (db `k6`, no auth)

To stream live k6 metrics into it, set `GRAFANA=1` when invoking `run.sh`
(see §5), or pass `--out influxdb=http://localhost:8086/k6` to `k6 run`
directly.

---

## 3. Auth — pick one of two strategies

### Strategy A — SaaS login per VU (the current setup)

`lib/auth.js` calls `GET /login?email=…&password=…` against
`SAAS_URL` and caches the access token per VU. Real user flow.

**User pool:** Edit [data/users.json](data/users.json) — keep 5 accounts on the
same tenant for the standard mix. Each VU picks an account by
`(vu.idInTest - 1) % users.length` (see [lib/users.js](lib/users.js)), so with
100 VUs and 5 accounts you get 20 VUs per account, each logging in once.
Entries with password `REPLACE_ME` are skipped, so the file works fine while
you're still filling it in.

Why 5, not 1 or 50:

- 1 account → SaaS-validate cache is 100% hot, single user-scope on every
  Mongo query — artificially fast.
- 5 accounts (same tenant) → realistic cache miss/hit pattern, different
  user-scoped queries, one per-tenant Mongo DB.
- 50+ accounts → you're now load-testing SaaS signup too. Use only when
  testing tenant fan-out, and use different tenants then.

> ⚠️ The login burst (`scenarios/02-login.js`) showed **p95 ≈ 17 s** in
> `results/02-login.json`. SaaS login is the slowest hop in the stack — keep
> ramp gentle (≤ 50 VUs) until that's investigated, otherwise every other
> scenario inherits the same warm-up tax.

### Strategy B — Pre-minted JWT (skip SaaS entirely)

For load-testing only the monolith, generate a JWT once and reuse it:

```bash
cd ../backend/seyo-services
TOKEN=$(node -e "
  const jwt = require('jsonwebtoken');
  console.log(jwt.sign(
    { userId: '000000000000000000000001', tenantId: 'loadtest',
      email: 'loadtest@seyo.ai', roles: ['admin'] },
    process.env.JWT_SECRET || 'I3ryNEFTYrjvDyh3I3ryNEFTYrjvDyh3I3ryNEFTYrjvDyh3',
    { expiresIn: '7d' }
  ));
")
echo "$TOKEN"
export TOKEN
```

Then pass it through:

```bash
k6 run -e TOKEN="$TOKEN" -e BASE_URL=http://192.168.0.130:3000 \
       scenarios/03-catalogue-reads.js
```

The `getToken()` helper in [lib/auth.js](lib/auth.js) returns the env token
when present, so every scenario picks it up automatically. **Use B for
service-by-service runs**; use A only when testing SaaS itself.

---

## 4. Step-by-step service-by-service plan

Run in this order — each step builds on the previous and lets you isolate
where regressions appear.

| #   | Step                | Scenario                | What it proves                                     | Expected p95 |
| --- | ------------------- | ----------------------- | -------------------------------------------------- | ------------ |
| 1   | **Smoke**           | `01-smoke-all.js`       | Service is up; every module mounted                | < 100 ms     |
| 2   | **Auth**            | `02-login.js`           | SaaS can sign in under burst (skip if using TOKEN) | < 1.5 s      |
| 3   | **Catalogue reads** | `03-catalogue-reads.js` | Small list endpoints are cheap                     | < 200 ms     |
| 4   | **Checklist**       | `04-checklist.js`       | Checklist tree reads stay fast                     | < 500 ms     |
| 5   | **Schedule**        | `08-schedule.js`        | Per-tenant Mongo pool behaves                      | < 800 ms     |
| 6   | **Inspection**      | `05-inspection.js`      | Largest read surface holds                         | < 800 ms     |
| 7   | **Task**            | `06-task.js`            | Aggregates (ageing / today / overdue) hold         | < 1.5 s      |
| 8   | **Workflow**        | `07-workflow.js`        | v1 + v2 listing-details OK                         | < 1.5 s      |
| 9   | **Analytics**       | `10-analytics.js`       | Aggregate reads on populated data                  | < 2.5 s      |
| 10  | **Reports**         | `09-reports.js`         | Chromium PDF render under low concurrency          | < 5 s        |
| 11  | **Mixed user-mix**  | `11-mixed-reads.js`     | 100 concurrent users hold all together             | < 1.5 s      |

Each scenario uses the same VU profile by default:

```
30s ramp 0  → 20 VUs
1m ramp 20  → 50 VUs
2m hold 50 VUs
30s ramp 50 → 0
```

Total ≈ 4 min per scenario, so the full sweep takes ~45 min.

### One-liners

```bash
# 1. Smoke
k6 run scenarios/01-smoke-all.js

# 3. Catalogue
k6 run -e TOKEN="$TOKEN" scenarios/03-catalogue-reads.js

# 11. Mixed mix
k6 run -e TOKEN="$TOKEN" scenarios/11-mixed-reads.js
```

### Or use the orchestrator

```bash
./run.sh smoke                     # step 1
./run.sh login                     # step 2 (SaaS only)
TOKEN=$TOKEN ./run.sh reads        # steps 3..8 + 10 in order
TOKEN=$TOKEN ./run.sh reports      # step 9
TOKEN=$TOKEN ./run.sh mixed        # step 11
GRAFANA=1 TOKEN=$TOKEN ./run.sh all   # everything, streaming to Grafana
```

Per-scenario summary JSON lands in [results/](results/) named after the
scenario, e.g. `results/04-checklist.json`.

---

## 5. Watching the run in Grafana

1. Start the stack (§2).
2. Run any scenario with `GRAFANA=1`:

   ```bash
   GRAFANA=1 TOKEN="$TOKEN" ./run.sh scenarios/05-inspection.js
   ```

3. Open http://localhost:3001 → **Dashboards → Seyo Load Test (k6)**.
4. Set refresh to **5s**, time range to **Last 15 minutes**.

The dashboard shows:

- **VUs active**, **Requests/s**, **Error rate %**, **p95 latency** (stat cards)
- **Latency p50 / p95 / p99** trend
- **Requests/s by endpoint** (uses the `name` tag set in every scenario)
- **p95 latency by endpoint** trend
- **Last p95 per endpoint** table

Every scenario tags requests via `{ tags: { name: '<endpoint>' } }`, so the
"by endpoint" panels work out of the box. If you add a new request, pass a
`name` tag and it'll appear.

---

## 6. Recording timings per endpoint (CI-friendly)

For a per-endpoint table without Grafana, parse the streamed JSON:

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

---

## 7. Things that will skew your numbers

1. **JWT mismatch** — if the monolith and your token use different `JWT_SECRET`,
   every authenticated call returns 401 fast and looks like good latency.
   Verify with `curl -H "Authorization: Bearer $TOKEN" $BASE_URL/api/v1/tags`.
2. **Tenant routing** — schedule/recurring use per-tenant Mongo databases.
   Set `TENANT_ID=loadtest` so all VUs share one DB instead of fanning out.
3. **Pre-existing data** — list endpoints with empty collections finish in
   2 ms and lie about real-world performance. Seed at least a few thousand
   rows per collection before drawing conclusions.
4. **Chromium reports** — never include `09-reports.js` in the mixed mix; it
   will dominate CPU and inflate every other panel.
5. **Upload routes** — not covered by any default scenario. They hit Azure
   Blob with multipart bodies and need their own dedicated run.
6. **TLS warm-up** — `02-login.js` showed 26 ms average TLS handshake to
   SaaS. Compare with `insecureSkipTLSVerify: true` + warm connections only.
7. **Logger overhead** — the monolith logs every request via pino. On a small
   box, stdout is often the bottleneck; set `LOG_LEVEL=warn` on the server.

---

## 8. Adding a new scenario

Copy the closest existing file as a starting point and:

1. Add or reuse endpoint constants in [config/env.qa.js](config/env.qa.js).
2. Wrap every `http.*` call with `authHeaders(token, { name: '<id>' })` so the
   Grafana "by endpoint" panels work.
3. Pick a threshold preset from [lib/checks.js](lib/checks.js)
   (`FAST_THRESHOLDS`, `WRITE_THRESHOLDS`, `REPORT_THRESHOLDS`, `AI_THRESHOLDS`).
4. Wire it into [run.sh](run.sh) under the appropriate group.

For **write** scenarios:

- Use a low VU count (≤ 20) for the first run — you don't want to fill Mongo.
- Always pair `POST` with the corresponding `DELETE` in the same iteration so
  the dataset stays bounded.
- Tag mutation requests with `name: 'X_create' / 'X_delete'` so Grafana
  shows them on separate lines.

---

## 9. Reporting template

Per run, capture:

| Field            | How                                                         |
| ---------------- | ----------------------------------------------------------- |
| Scenario         | filename                                                    |
| Build / SHA      | `cd ../backend/seyo-services && git rev-parse --short HEAD` |
| VUs (max)        | from summary JSON                                           |
| RPS (avg / peak) | from summary JSON                                           |
| Error rate       | `http_req_failed`                                           |
| p50 / p95 / p99  | `http_req_duration`                                         |
| Per-endpoint p95 | from §6 jq snippet or Grafana table                         |
| Server CPU / RSS | `top -b -n N -d 5 -p $(pidof node)` or container metrics    |

Keep one folder per run under `results/<YYYY-MM-DD>-<scenario>/` so you can
diff regressions across builds.
