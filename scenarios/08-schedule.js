// scenarios/08-schedule.js — schedule + calendar + recurring-schedule reads
//
// Schedule routes use per-tenant Mongo databases (seyo_${tenantId}). Heavy
// fan-out across many tenant IDs will spawn many connections — keep VUs and
// tenants bounded.
//
//   k6 run -e TOKEN=$TOKEN scenarios/08-schedule.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE_URL, ENDPOINTS } from '../config/env.qa.js';
import { authHeaders, getToken } from '../lib/auth.js';
import { FAST_THRESHOLDS } from '../lib/checks.js';
import { pickUser } from '../lib/users.js';

export const options = {
  insecureSkipTLSVerify: true,
  stages: [
    { duration: '30s', target: 10 },
    { duration: '1m',  target: 30 },
    { duration: '2m',  target: 30 },
    { duration: '30s', target: 0  },
  ],
  thresholds: FAST_THRESHOLDS,
};

export default function () {
  const u = pickUser();
  const token = getToken(u.email, u.password);

  const sched = http.get(
    `${BASE_URL}${ENDPOINTS.scheduleList}`,
    authHeaders(token, { name: 'schedule_list' })
  );
  check(sched, { 'schedule: 2xx': r => r.status >= 200 && r.status < 300 });

  const cal = http.get(
    `${BASE_URL}${ENDPOINTS.calendarList}`,
    authHeaders(token, { name: 'calendar_list' })
  );
  check(cal, { 'calendar: 2xx': r => r.status >= 200 && r.status < 300 });

  const calView = http.get(
    `${BASE_URL}${ENDPOINTS.calendarList}/view`,
    authHeaders(token, { name: 'calendar_view' })
  );
  check(calView, { 'calendar view: 2xx': r => r.status >= 200 && r.status < 300 });

  const recList = http.get(
    `${BASE_URL}${ENDPOINTS.recurringList}`,
    authHeaders(token, { name: 'recurring_list' })
  );
  check(recList, { 'recurring: 2xx': r => r.status >= 200 && r.status < 300 });

  const recToday = http.get(
    `${BASE_URL}${ENDPOINTS.recurringList}/today`,
    authHeaders(token, { name: 'recurring_today' })
  );
  check(recToday, { 'recurring today: 2xx': r => r.status >= 200 && r.status < 300 });

  sleep(1);
}
