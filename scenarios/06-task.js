// scenarios/06-task.js — task read surface + analytics-style aggregates
//
//   k6 run -e TOKEN=$TOKEN scenarios/06-task.js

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
    `${BASE_URL}${ENDPOINTS.taskList}`,
    authHeaders(token, { name: 'task_list' })
  );
  check(listRes, { 'list: 2xx': r => r.status >= 200 && r.status < 300 });

  // Aggregate POSTs (read-shaped — they don't mutate)
  const empty = JSON.stringify({});

  const ageing = http.post(
    `${BASE_URL}${ENDPOINTS.taskList}/task-ageing`,
    empty, authHeaders(token, { name: 'task_ageing' })
  );
  check(ageing, { 'ageing: 2xx': r => r.status >= 200 && r.status < 300 });

  const todays = http.post(
    `${BASE_URL}${ENDPOINTS.taskList}/get-todays-tasks`,
    empty, authHeaders(token, { name: 'tasks_today' })
  );
  check(todays, { 'today: 2xx': r => r.status >= 200 && r.status < 300 });

  const overdue = http.post(
    `${BASE_URL}${ENDPOINTS.taskList}/get-overdue-tasks`,
    empty, authHeaders(token, { name: 'tasks_overdue' })
  );
  check(overdue, { 'overdue: 2xx': r => r.status >= 200 && r.status < 300 });

  sleep(1);
}
