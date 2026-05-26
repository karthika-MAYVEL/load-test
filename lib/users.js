// lib/users.js — pool helpers for the load-test user roster.
//
// Each k6 VU has its own JS runtime, so we use `vu.idInTest` to deterministically
// assign each VU to a user from data/users.json. This keeps the per-VU token
// cache effective (each VU logs in once and reuses for the run) and spreads
// requests across users so SaaS-validate / Mongo caches see realistic patterns.

import { SharedArray } from 'k6/data';
import exec from 'k6/execution';

// SharedArray loads the JSON once across all VUs (memory-efficient).
const users = new SharedArray('users', () =>
  JSON.parse(open('../data/users.json'))
);

/**
 * Pick a user for the current VU. Deterministic per VU: VU #1 always gets
 * users[0], VU #2 → users[1], … round-robin once we run out of accounts.
 *
 * Filters out template entries whose password is still REPLACE_ME so partial
 * rosters don't break the run.
 */
export function pickUser() {
  const usable = users.filter(u => u.password && u.password !== 'REPLACE_ME');
  if (usable.length === 0) {
    throw new Error(
      'No usable accounts in data/users.json — every password is REPLACE_ME. ' +
      'Either fill them in or set TOKEN env to a pre-minted JWT.'
    );
  }
  const idx = (exec.vu.idInTest - 1) % usable.length;
  return usable[idx];
}

export function userCount() {
  return users.filter(u => u.password && u.password !== 'REPLACE_ME').length;
}
