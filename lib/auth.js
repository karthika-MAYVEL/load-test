// lib/auth.js — login + token helpers for seyo load tests
//
// SaaS login is a GET request with credentials in the query string.
// Returns: { success, access_token, existingUser }
// JWT lifetime is 30 days, so one login per VU is enough for any run.
//
// To skip SaaS login entirely (recommended when load-testing the monolith only),
// pass a pre-minted token via env:    -e TOKEN=eyJhbGciOi...

import http from 'k6/http';
import { SAAS_URL, ENDPOINTS, TENANT_ID } from '../config/env.qa.js';

/**
 * Perform a login against SaaS and return the access token.
 * Throws if login fails — callers should let the VU fail loudly.
 */
export function login(email, password) {
  const url = `${SAAS_URL}${ENDPOINTS.login}` +
    `?email=${encodeURIComponent(email)}` +
    `&password=${encodeURIComponent(password)}`;

  const res = http.get(url, {
    tags: { name: 'auth_login' },     // groups all login calls in metrics
  });

  if (res.status !== 200) {
    throw new Error(
      `Login failed for ${email}: HTTP ${res.status} — body: ${res.body}`
    );
  }

  let body;
  try {
    body = JSON.parse(res.body);
  } catch (e) {
    throw new Error(`Login response was not JSON: ${res.body}`);
  }

  if (!body.success || !body.access_token) {
    throw new Error(
      `Login response missing access_token. Got: ${JSON.stringify(body)}`
    );
  }

  return body.access_token;
}

// Per-VU token cache. Each VU has its own JS runtime, so this cache is per-VU
// automatically. With 100 VUs and no env-supplied token, that's 100 logins total.
let cachedToken = null;

export function getToken(email, password) {
  // 1. Prefer env-supplied token — skips SaaS entirely.
  if (__ENV.TOKEN) return __ENV.TOKEN;
  // 2. Otherwise log in once per VU and reuse.
  if (!cachedToken) {
    cachedToken = login(email, password);
  }
  return cachedToken;
}

/**
 * Build standard auth headers for monolith / AI calls.
 * Adds x-tenant-id when TENANT_ID env is set — some monolith routes prefer it
 * over the JWT-derived tenant.
 */
export function authHeaders(token, extraTags = {}) {
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
  if (TENANT_ID) headers['x-tenant-id'] = TENANT_ID;
  return { headers, tags: extraTags };
}
