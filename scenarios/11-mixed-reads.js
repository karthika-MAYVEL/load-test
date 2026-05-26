// scenarios/11-mixed-reads.js — realistic user-mix (read-only)
//
// One VU per "session": list tags, list checklists, list inspections, list
// tasks, list workflows, peek dashboard. Heaviest realistic GET mix without
// touching writes, uploads, or Chromium-backed reports.
//
//   k6 run -e TOKEN=$TOKEN scenarios/11-mixed-reads.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE_URL, ENDPOINTS } from '../config/env.qa.js';
import { authHeaders, getToken } from '../lib/auth.js';
import { FAST_THRESHOLDS } from '../lib/checks.js';
import { pickUser } from '../lib/users.js';

export const options = {
  insecureSkipTLSVerify: true,
  stages: [
    { duration: '1m',  target: 50  },
    { duration: '3m',  target: 100 },   // sustained 100 concurrent sessions
    { duration: '2m',  target: 100 },
    { duration: '30s', target: 0   },
  ],
  thresholds: FAST_THRESHOLDS,
};

const mix = [
  ['tags',           ENDPOINTS.tagsList],
  ['checklist',      ENDPOINTS.checklistList],
  ['inspection',     ENDPOINTS.inspectionList],
  ['tasks',          ENDPOINTS.taskList],
  ['workflow',       ENDPOINTS.workflowList],
  ['workflow_v2',    ENDPOINTS.workflowV2List],
  ['schedule',       ENDPOINTS.scheduleList],
  ['calendar',       ENDPOINTS.calendarList],
  ['response_type',  ENDPOINTS.responseTypeList],
  ['inspection_status', ENDPOINTS.inspectionStatusList],
];

export default function () {
  const u = pickUser();
  const token = getToken(u.email, u.password);

  for (const [name, path] of mix) {
    const res = http.get(`${BASE_URL}${path}`, authHeaders(token, { name }));
    check(res, { [`${name}: 2xx`]: r => r.status >= 200 && r.status < 300 });
  }
  sleep(1);
}
