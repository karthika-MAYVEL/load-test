// scenarios/07-workflow.js — workflow v1 + v2 read surface
//
//   k6 run -e TOKEN=$TOKEN scenarios/07-workflow.js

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

  // v1
  const v1List = http.get(
    `${BASE_URL}${ENDPOINTS.workflowList}`,
    authHeaders(token, { name: 'workflow_v1_list' })
  );
  check(v1List, { 'v1 list: 2xx': r => r.status >= 200 && r.status < 300 });

  const v1GetAll = http.post(
    `${BASE_URL}${ENDPOINTS.workflowList}/get-all-workflows`,
    JSON.stringify({}),
    authHeaders(token, { name: 'workflow_v1_get_all' })
  );
  check(v1GetAll, { 'v1 get-all: 2xx': r => r.status >= 200 && r.status < 300 });

  // v2
  const v2List = http.get(
    `${BASE_URL}${ENDPOINTS.workflowV2List}`,
    authHeaders(token, { name: 'workflow_v2_list' })
  );
  check(v2List, { 'v2 list: 2xx': r => r.status >= 200 && r.status < 300 });

  // Detail
  try {
    const first = JSON.parse(v1List.body)?.data?.[0];
    if (first?._id) {
      const detail = http.get(
        `${BASE_URL}${ENDPOINTS.workflowList}/${first._id}/get-listing-details`,
        authHeaders(token, { name: 'workflow_listing_details' })
      );
      check(detail, { 'listing: 2xx': r => r.status >= 200 && r.status < 300 });
    }
  } catch { /* ignore */ }

  sleep(1);
}
