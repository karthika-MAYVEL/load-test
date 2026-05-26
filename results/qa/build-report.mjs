#!/usr/bin/env node
// build-report.mjs — per-endpoint clean report from k6 streamed JSON.
//
// Reads every results/qa/<scenario>.raw.json (newline-delimited JSON emitted
// by `k6 run --out json=...`) and produces:
//   - results/qa/REPORT.md   markdown table per scenario + overall summary
//   - results/qa/REPORT.csv  one row per (scenario, endpoint, method)
//
// Metrics per endpoint: count, errors, error %, avg, p50, p95, p99, max.

import { readdirSync, readFileSync, writeFileSync, createReadStream } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HERE = __dirname;

function quantile(sortedAsc, q) {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const pos = (sortedAsc.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (pos - lo);
}

function fmtMs(n) {
  if (n == null || Number.isNaN(n)) return '-';
  if (n >= 10000) return (n / 1000).toFixed(2) + 's';
  return n.toFixed(0) + 'ms';
}

async function processRawFile(path) {
  // endpoints: Map<key, { name, method, status0, durations[], errors, total }>
  const endpoints = new Map();
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line) continue;
    let pt;
    try { pt = JSON.parse(line); } catch { continue; }
    if (pt.type !== 'Point') continue;
    const tags = pt.data?.tags || {};
    if (!tags.name) continue; // skip unnamed/system metrics

    const key = `${tags.method || 'GET'} ${tags.name}`;
    let row = endpoints.get(key);
    if (!row) {
      row = {
        name: tags.name,
        method: tags.method || 'GET',
        durations: [],
        statuses: {},
        errors: 0,
        total: 0,
      };
      endpoints.set(key, row);
    }

    if (pt.metric === 'http_req_duration') {
      row.durations.push(pt.data.value);
      row.total += 1;
      const s = String(tags.status || '0');
      row.statuses[s] = (row.statuses[s] || 0) + 1;
      if (tags.expected_response === 'false' || +s >= 400 || s === '0') {
        // counted later via http_req_failed for accuracy
      }
    } else if (pt.metric === 'http_req_failed') {
      if (pt.data.value === 1) row.errors += 1;
    }
  }
  return endpoints;
}

function rowStats(row) {
  const d = row.durations.slice().sort((a, b) => a - b);
  return {
    count: d.length,
    errors: row.errors,
    errRate: d.length ? (row.errors / d.length) * 100 : 0,
    avg: d.length ? d.reduce((a, b) => a + b, 0) / d.length : 0,
    p50: quantile(d, 0.5),
    p95: quantile(d, 0.95),
    p99: quantile(d, 0.99),
    max: d.length ? d[d.length - 1] : 0,
    statuses: row.statuses,
  };
}

function renderMd(scenario, endpoints) {
  if (endpoints.size === 0) return `## ${scenario}\n\n_no requests recorded_\n`;
  const rows = [...endpoints.values()]
    .map((r) => ({ ...r, ...rowStats(r) }))
    .sort((a, b) => b.p95 - a.p95);

  const totalReqs = rows.reduce((a, r) => a + r.count, 0);
  const totalErr = rows.reduce((a, r) => a + r.errors, 0);
  const errPct = totalReqs ? ((totalErr / totalReqs) * 100).toFixed(2) : '0.00';

  let out = `## ${scenario}\n\n`;
  out += `**Requests:** ${totalReqs}   **Errors:** ${totalErr} (${errPct}%)\n\n`;
  out += '| Endpoint | Method | Count | Err% | avg | p50 | p95 | p99 | max | statuses |\n';
  out += '|---|---|---:|---:|---:|---:|---:|---:|---:|---|\n';
  for (const r of rows) {
    const status = Object.entries(r.statuses)
      .map(([s, n]) => `${s}:${n}`)
      .join(' ');
    out += `| \`${r.name}\` | ${r.method} | ${r.count} | ${r.errRate.toFixed(1)} | ${fmtMs(r.avg)} | ${fmtMs(r.p50)} | ${fmtMs(r.p95)} | ${fmtMs(r.p99)} | ${fmtMs(r.max)} | ${status} |\n`;
  }
  return out + '\n';
}

function renderCsv(allRows) {
  let out = 'scenario,endpoint,method,count,errors,err_pct,avg_ms,p50_ms,p95_ms,p99_ms,max_ms\n';
  for (const r of allRows) {
    out += `${r.scenario},${r.name},${r.method},${r.count},${r.errors},${r.errRate.toFixed(2)},${r.avg.toFixed(1)},${r.p50.toFixed(1)},${r.p95.toFixed(1)},${r.p99.toFixed(1)},${r.max.toFixed(1)}\n`;
  }
  return out;
}

const files = readdirSync(HERE)
  .filter((f) => f.endsWith('.raw.json'))
  .sort();

if (files.length === 0) {
  console.error('No *.raw.json files found in', HERE);
  process.exit(1);
}

let md = `# QA Load Test — Per-Endpoint Report\n\n`;
md += `Generated: ${new Date().toISOString()}\n`;
md += `Source: results/qa/*.raw.json (k6 streamed JSON)\n\n`;
md += `Latency columns are HTTP request duration (network + server). All times in ms\n`;
md += `unless suffixed with s. Endpoints are sorted by p95 latency, slowest first.\n\n`;
md += `---\n\n`;

const allRows = [];
const overallSummary = [];

for (const f of files) {
  const scenario = f.replace(/\.raw\.json$/, '');
  process.stderr.write(`Parsing ${f}... `);
  const endpoints = await processRawFile(join(HERE, f));
  process.stderr.write(`${endpoints.size} endpoints\n`);
  md += renderMd(scenario, endpoints);
  for (const r of endpoints.values()) {
    const s = rowStats(r);
    allRows.push({ scenario, name: r.name, method: r.method, ...s });
    overallSummary.push({ scenario, name: r.name, method: r.method, ...s });
  }
}

// Top offenders across all scenarios
md += `---\n\n## Top 20 slowest endpoints across all scenarios (by p95)\n\n`;
md += '| Scenario | Endpoint | Method | Count | Err% | p50 | p95 | p99 | max |\n';
md += '|---|---|---|---:|---:|---:|---:|---:|---:|\n';
overallSummary
  .filter((r) => r.count >= 3) // ignore one-shot smoke calls
  .sort((a, b) => b.p95 - a.p95)
  .slice(0, 20)
  .forEach((r) => {
    md += `| ${r.scenario} | \`${r.name}\` | ${r.method} | ${r.count} | ${r.errRate.toFixed(1)} | ${fmtMs(r.p50)} | ${fmtMs(r.p95)} | ${fmtMs(r.p99)} | ${fmtMs(r.max)} |\n`;
  });

md += `\n## Endpoints with errors\n\n`;
const errs = overallSummary.filter((r) => r.errors > 0).sort((a, b) => b.errRate - a.errRate);
if (errs.length === 0) {
  md += `_none_\n`;
} else {
  md += '| Scenario | Endpoint | Method | Count | Errors | Err% |\n';
  md += '|---|---|---|---:|---:|---:|\n';
  for (const r of errs) {
    md += `| ${r.scenario} | \`${r.name}\` | ${r.method} | ${r.count} | ${r.errors} | ${r.errRate.toFixed(1)}% |\n`;
  }
}

writeFileSync(join(HERE, 'REPORT.md'), md);
writeFileSync(join(HERE, 'REPORT.csv'), renderCsv(allRows));
console.error(`\nWrote ${join(HERE, 'REPORT.md')}`);
console.error(`Wrote ${join(HERE, 'REPORT.csv')}`);
