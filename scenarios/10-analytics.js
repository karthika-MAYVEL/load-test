// scenarios/10-analytics.js — analytics + dashboard + visualization reads
//
//   k6 run -e TOKEN=$TOKEN scenarios/10-analytics.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE_URL, ENDPOINTS } from '../config/env.qa.js';
import { authHeaders, getToken } from '../lib/auth.js';
import { FAST_THRESHOLDS } from '../lib/checks.js';
import { pickUser } from '../lib/users.js';

export const options = {
  insecureSkipTLSVerify: true,
  stages: [
    { duration: '30s', target: 20 },
    { duration: '1m',  target: 50 },
    { duration: '2m',  target: 50 },
    { duration: '30s', target: 0  },
  ],
  thresholds: FAST_THRESHOLDS,
};

export default function () {
  const u = pickUser();
  const token = getToken(u.email, u.password);

  const data = http.get(
    `${BASE_URL}${ENDPOINTS.analyticsData}`,
    authHeaders(token, { name: 'analytics_data' })
  );
  check(data, { 'data: 2xx': r => r.status >= 200 && r.status < 300 });

  const dash = http.get(
    `${BASE_URL}${ENDPOINTS.dashboardList}`,
    authHeaders(token, { name: 'dashboard_list' })
  );
  check(dash, { 'dashboards: 2xx': r => r.status >= 200 && r.status < 300 });

  // visualization routes are unauthenticated
  const vis = http.get(
    `${BASE_URL}${ENDPOINTS.visualizationList}`,
    { tags: { name: 'visualization_list' } }
  );
  check(vis, { 'viz: 2xx': r => r.status >= 200 && r.status < 300 });

  sleep(1);
}
