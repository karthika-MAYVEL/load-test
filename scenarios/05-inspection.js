// scenarios/05-inspection.js — inspection read surface
//
// Inspection is the largest read+write surface. This script only exercises the
// safe read paths (list, count, status) and skips POST/PATCH writes.
//
//   k6 run -e TOKEN=$TOKEN scenarios/05-inspection.js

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

  const listRes = http.get(
    `${BASE_URL}${ENDPOINTS.inspectionList}`,
    authHeaders(token, { name: 'inspection_list' })
  );
  check(listRes, { 'list: 2xx': r => r.status >= 200 && r.status < 300 });

  const statusRes = http.get(
    `${BASE_URL}${ENDPOINTS.inspectionList}/inspectionStatus`,
    authHeaders(token, { name: 'inspection_status' })
  );
  check(statusRes, { 'status: 2xx': r => r.status >= 200 && r.status < 300 });

  // Detail of first inspection if list returned anything
  try {
    const first = JSON.parse(listRes.body)?.data?.[0];
    if (first?._id) {
      const detail = http.get(
        `${BASE_URL}${ENDPOINTS.inspectionList}/${first._id}`,
        authHeaders(token, { name: 'inspection_detail' })
      );
      check(detail, { 'detail: 2xx': r => r.status >= 200 && r.status < 300 });

      const basic = http.get(
        `${BASE_URL}${ENDPOINTS.inspectionList}/${first._id}/get-inspection-basic-details`,
        authHeaders(token, { name: 'inspection_basic' })
      );
      check(basic, { 'basic: 2xx': r => r.status >= 200 && r.status < 300 });
    }
  } catch { /* ignore */ }

  sleep(1);
}
