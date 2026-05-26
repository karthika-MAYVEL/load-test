// scenarios/04-checklist.js — checklist read surface
//
// Exercises list and library reads on the checklist module. Skips writes by
// default (CREATE-DELETE pairs left in a TODO block so you can opt in).
//
//   k6 run -e TOKEN=$TOKEN scenarios/04-checklist.js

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

  // 1. list checklists (paginated default)
  const listRes = http.get(
    `${BASE_URL}${ENDPOINTS.checklistList}`,
    authHeaders(token, { name: 'checklist_list' })
  );
  check(listRes, { 'list: 2xx': r => r.status >= 200 && r.status < 300 });

  // 2. library (master collection)
  const libRes = http.get(
    `${BASE_URL}${ENDPOINTS.checklistList}/get-checklist-library`,
    authHeaders(token, { name: 'checklist_library' })
  );
  check(libRes, { 'library: 2xx': r => r.status >= 200 && r.status < 300 });

  // 3. all-for-filter (lightweight projection)
  const filterRes = http.get(
    `${BASE_URL}${ENDPOINTS.checklistList}/get-all-checklist-for-filter`,
    authHeaders(token, { name: 'checklist_filter' })
  );
  check(filterRes, { 'filter: 2xx': r => r.status >= 200 && r.status < 300 });

  // 4. detail read of the first checklist (if any)
  try {
    const first = JSON.parse(listRes.body)?.data?.[0];
    if (first?._id) {
      const detail = http.get(
        `${BASE_URL}${ENDPOINTS.checklistList}/${first._id}`,
        authHeaders(token, { name: 'checklist_detail' })
      );
      check(detail, { 'detail: 2xx': r => r.status >= 200 && r.status < 300 });
    }
  } catch { /* swallow — list shape may differ */ }

  sleep(1);
}
