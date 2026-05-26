// scenarios/03-catalogue-reads.js — catalogue list endpoints (read-heavy)
//
// Targets small, cacheable list endpoints: tags, responseType, taskStatus,
// inspectionStatus, workflowStatus, activityStatus, role. These are the safest
// surface to push concurrency on — they should be sub-100ms p95 if Mongo is
// happy.
//
//   k6 run -e TOKEN=$TOKEN scenarios/03-catalogue-reads.js
//   k6 run -e TOKEN=$TOKEN --vus 50 --duration 2m scenarios/03-catalogue-reads.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE_URL, ENDPOINTS } from '../config/env.qa.js';
import { authHeaders, getToken } from '../lib/auth.js';
import { FAST_THRESHOLDS } from '../lib/checks.js';
import { pickUser } from '../lib/users.js';

export const options = {
  insecureSkipTLSVerify: true,
  stages: [
    { duration: '30s', target: 20  },
    { duration: '1m',  target: 50  },
    { duration: '2m',  target: 50  },
    { duration: '30s', target: 0   },
  ],
  thresholds: FAST_THRESHOLDS,
};

const reads = [
  ['tags',           ENDPOINTS.tagsList],
  ['responseType',   ENDPOINTS.responseTypeList],
  ['responseValue',  ENDPOINTS.responseValueList],
  ['taskStatus',     ENDPOINTS.taskStatusList],
  ['inspectionStatus', ENDPOINTS.inspectionStatusList],
  ['workflowStatus', ENDPOINTS.workflowStatusList],
  ['activityStatus', ENDPOINTS.activityStatusList],
  ['role',           ENDPOINTS.roleList],
];

export default function () {
  const u = pickUser();
  const token = getToken(u.email, u.password);

  for (const [name, path] of reads) {
    const res = http.get(`${BASE_URL}${path}`, authHeaders(token, { name }));
    check(res, {
      [`${name}: 2xx`]: (r) => r.status >= 200 && r.status < 300,
    });
  }
  sleep(1);
}
