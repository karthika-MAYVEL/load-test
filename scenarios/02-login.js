// scenarios/02-login.js — login burst test
//
// Stages let us run smoke -> baseline -> target inside a single script.
// Override with CLI flags to run only one stage:
//   k6 run --vus 1 --iterations 1 scenarios/02-login.js     (smoke)
//   k6 run --vus 5 --duration 30s   scenarios/02-login.js   (baseline)
//   k6 run                           scenarios/02-login.js  (full target, 200 VUs)

import http from 'k6/http';
import { check, sleep } from 'k6';
import { SAAS_URL, ENDPOINTS } from '../config/env.qa.js';
import { FAST_THRESHOLDS, isOkJson } from '../lib/checks.js';
import { pickUser } from '../lib/users.js';

export const options = {
  // SaaS uses HTTPS with a self-signed cert — accept it.
  insecureSkipTLSVerify: true,

  // Default profile: ramp to 200 VUs target. CLI flags override.
  stages: [
    { duration: '30s', target: 50  },   // warm-up
    { duration: '1m',  target: 200 },   // ramp to target
    { duration: '2m',  target: 200 },   // hold target
    { duration: '30s', target: 0   },   // ramp down
  ],

  thresholds: FAST_THRESHOLDS,
};

export default function () {
  const user = pickUser();   // round-robin across data/users.json
  const url = `${SAAS_URL}${ENDPOINTS.login}` +
    `?email=${encodeURIComponent(user.email)}` +
    `&password=${encodeURIComponent(user.password)}`;

  const res = http.get(url, { tags: { name: 'auth_login' } });

  const ok = check(res, {
    'status is 200':        (r) => r.status === 200,
    'body is JSON':         (r) => isOkJson(r),
    'has access_token':     (r) => {
      try { return !!JSON.parse(r.body).access_token; } catch { return false; }
    },
  });

  if (!ok && __ITER === 0 && __VU === 1) {
    // Log once to help debug on the first failed iteration.
    console.error(`Login failed: status=${res.status}, body=${res.body}`);
  }

  sleep(1);  // pacing — real users don't hammer login at 0ms intervals
}