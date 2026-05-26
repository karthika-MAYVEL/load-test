import http from 'k6/http';
import { check } from 'k6';
import { BASE_URL, ENDPOINTS } from './config/env.qa.js';

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: {
    http_req_failed: ['rate==0'],
  },
};

export default function () {
  const url = `${BASE_URL}${ENDPOINTS.health}`;
  const res = http.get(url);

  check(res, {
    'reachable (status != 0)': (r) => r.status !== 0,
    'not 5xx':                  (r) => r.status < 500,
  });

  console.log(`Smoke -> GET ${url}`);
  console.log(`Status: ${res.status}  |  Duration: ${res.timings.duration.toFixed(0)} ms`);
  if (res.status >= 400) console.log(`Body: ${res.body}`);
}
