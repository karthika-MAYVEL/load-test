// scenarios/01-smoke-all.js — health + every */version endpoint
//
// Purpose: confirms the monolith is up, every module is mounted, and base
// routing works. No auth required. Run this first — if it fails, no point
// running anything else.
//
//   k6 run scenarios/01-smoke-all.js

import http from 'k6/http';
import { check } from 'k6';
import { BASE_URL, ENDPOINTS } from '../config/env.qa.js';

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: {
    http_req_failed: ['rate==0'],
    http_req_duration: ['p(95)<500'],
  },
};

const targets = [
  ['root',              ENDPOINTS.root],
  ['health',            ENDPOINTS.health],
  ['tagsVersion',       ENDPOINTS.tagsVersion],
  ['inspectionVersion', ENDPOINTS.inspectionVersion],
  ['workflowVersion',   ENDPOINTS.workflowVersion],
  ['reportsVersion',    ENDPOINTS.reportsVersion],
  ['uploadVersion',     ENDPOINTS.uploadVersion],
];

export default function () {
  for (const [name, path] of targets) {
    const res = http.get(`${BASE_URL}${path}`, { tags: { name } });
    check(res, {
      [`${name}: status<500`]: (r) => r.status < 500,
      [`${name}: status=200`]: (r) => r.status === 200,
    });
    console.log(`${name.padEnd(20)} ${res.status}  ${res.timings.duration.toFixed(0)}ms  ${path}`);
  }
}
