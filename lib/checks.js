// lib/checks.js — shared threshold presets and helpers
//
// Tune these after the first baseline run reveals real numbers.
// Presets are taken from the seyo load-test plan document.

export const FAST_THRESHOLDS = {
  http_req_failed: ['rate<0.01'],            // < 1%
  http_req_duration: ['p(95)<1500', 'p(99)<3000'],
};

export const WRITE_THRESHOLDS = {
  http_req_failed: ['rate<0.02'],            // < 2%
  http_req_duration: ['p(95)<2500', 'p(99)<5000'],
};

export const REPORT_THRESHOLDS = {
  http_req_failed: ['rate<0.02'],
  http_req_duration: ['p(95)<5000', 'p(99)<10000'],
};

export const AI_THRESHOLDS = {
  http_req_failed: ['rate<0.05'],            // < 5%
  http_req_duration: ['p(95)<20000', 'p(99)<40000'],
};

/**
 * Small helper for consistent "is the response a 2xx with JSON body" check.
 * Returns true on success, false on failure (so it composes into k6 `check`).
 */
export function isOkJson(res) {
  if (res.status < 200 || res.status >= 300) return false;
  try {
    JSON.parse(res.body);
    return true;
  } catch {
    return false;
  }
}