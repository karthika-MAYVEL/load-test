// scenarios/09-reports.js — reports module (low concurrency, slow)
//
// IMPORTANT: report creation spawns headless Chromium (@sparticuz/chromium).
// Single-digit RPS is realistic — never put this in the mixed-reads mix.
//
//   k6 run -e TOKEN=$TOKEN scenarios/09-reports.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE_URL, ENDPOINTS } from '../config/env.qa.js';
import { authHeaders, getToken } from '../lib/auth.js';
import { REPORT_THRESHOLDS } from '../lib/checks.js';
import { pickUser } from '../lib/users.js';

export const options = {
  insecureSkipTLSVerify: true,
  // Lower target — PDF rendering is CPU-heavy.
  stages: [
    { duration: '30s', target: 5  },
    { duration: '2m',  target: 10 },
    { duration: '1m',  target: 10 },
    { duration: '30s', target: 0  },
  ],
  thresholds: REPORT_THRESHOLDS,
};

export default function () {
  const u = pickUser();
  const token = getToken(u.email, u.password);

  const dash = http.get(
    `${BASE_URL}${ENDPOINTS.reportsDashboard}`,
    authHeaders(token, { name: 'reports_dashboard' })
  );
  check(dash, { 'dashboard: 2xx': r => r.status >= 200 && r.status < 300 });

  const orgs = http.get(
    `${BASE_URL}${ENDPOINTS.organizationList}`,
    authHeaders(token, { name: 'organizations_list' })
  );
  check(orgs, { 'orgs: 2xx/4xx': r => r.status < 500 });

  sleep(2);
}
