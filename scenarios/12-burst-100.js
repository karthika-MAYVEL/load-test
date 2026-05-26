// scenarios/12-burst-100.js — single thundering-herd burst of 100 concurrent
// requests per operation. Each op runs sequentially (so they don't compete),
// with 100 VUs each firing exactly one request.
//
// Measures: cold-burst latency. Avg / p50 / p95 / p99 / max land in the
// summary table tagged by op (login / checklist / inspection).
//
//   k6 run -e TOKEN=$TOKEN scenarios/12-burst-100.js
//
// Optional knobs:
//   -e BURST_SIZE=200       — change concurrency (default 100)
//   -e GAP=15               — seconds idle between ops (default 15)
//   -e SKIP_LOGIN=1         — skip the SaaS login burst (env TOKEN still used downstream)
//   -e SKIP_CHECKLIST=1     — skip checklist create burst (avoids writes)
//
// NOTE: each checklist-create iteration writes a real row to Mongo. A single
// run leaves 100 checklists titled "BurstTest-…" — clean up after if needed:
//   mongo seyo-loadtest --eval 'db.checklists.deleteMany({title:/^BurstTest-/})'

import http from 'k6/http';
import { check } from 'k6';
import { BASE_URL, SAAS_URL, ENDPOINTS } from '../config/env.qa.js';
import { authHeaders } from '../lib/auth.js';
import { pickUser } from '../lib/users.js';

const BURST_SIZE = Number(__ENV.BURST_SIZE || 100);
const GAP        = Number(__ENV.GAP || 15);           // seconds between ops
const OP_BUDGET  = 60;                                 // max wall-time per op (s)
const TOKEN      = __ENV.TOKEN || '';

// Build scenarios dynamically so SKIP_* flags can drop ops cleanly.
const ops = [];
if (!__ENV.SKIP_LOGIN)     ops.push({ key: 'login_burst',      exec: 'doLogin'      });
if (!__ENV.SKIP_CHECKLIST) ops.push({ key: 'checklist_burst',  exec: 'doChecklist'  });
ops.push({ key: 'inspection_burst', exec: 'doInspection' });

const scenarios = {};
ops.forEach((op, idx) => {
  scenarios[op.key] = {
    executor: 'per-vu-iterations',
    vus: BURST_SIZE,
    iterations: 1,
    maxDuration: `${OP_BUDGET}s`,
    startTime: `${idx * (OP_BUDGET + GAP)}s`,
    exec: op.exec,
    gracefulStop: '5s',
  };
});

export const options = {
  insecureSkipTLSVerify: true,
  scenarios,
  // No hard thresholds — we're measuring, not gating. Tag-scoped p95s show up
  // in the end-of-run summary because we tag every request with { op: ... }.
  thresholds: {
    'http_req_duration{op:login}':      ['p(95)>=0'],
    'http_req_duration{op:checklist}':  ['p(95)>=0'],
    'http_req_duration{op:inspection}': ['p(95)>=0'],
  },
};

// ─── ops ─────────────────────────────────────────────────────────────────────

export function doLogin() {
  const u = pickUser();
  const url = `${SAAS_URL}${ENDPOINTS.login}` +
    `?email=${encodeURIComponent(u.email)}` +
    `&password=${encodeURIComponent(u.password)}`;
  const r = http.get(url, { tags: { name: 'burst_login', op: 'login' } });
  check(r, { 'login 200': (x) => x.status === 200 });
}

export function doChecklist() {
  if (!TOKEN) {
    console.error('TOKEN env not set — checklist burst needs it');
    return;
  }
  const payload = JSON.stringify({
    title:       `BurstTest-${__VU}-${Date.now()}`,
    description: 'k6 burst load test (12-burst-100)',
    sections:    [],
    questions:   [],
  });
  const opts = authHeaders(TOKEN, { name: 'burst_checklist_create', op: 'checklist' });
  const r = http.post(`${BASE_URL}/api/v1/checklist/create-whole-checklist`, payload, opts);
  check(r, { 'checklist 201': (x) => x.status === 201 });
}

export function doInspection() {
  if (!TOKEN) {
    console.error('TOKEN env not set — inspection burst needs it');
    return;
  }
  const opts = authHeaders(TOKEN, { name: 'burst_inspection_list', op: 'inspection' });
  const r = http.get(`${BASE_URL}${ENDPOINTS.inspectionList}`, opts);
  check(r, { 'inspection 200': (x) => x.status === 200 });
}
