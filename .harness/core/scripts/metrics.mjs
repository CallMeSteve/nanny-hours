#!/usr/bin/env node
// Rule V3: collect the ratchet values from the reports of one checkout.
// Usage: node .harness/core/scripts/metrics.mjs <repo-dir> <config.json>
// Prints JSON: { tests, lines, branches, mutation }.
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const [dir, configPath] = process.argv.slice(2);
const read = (p) => JSON.parse(readFileSync(join(dir, p), 'utf8'));
const pure = JSON.parse(readFileSync(configPath, 'utf8')).pure_logic_paths;

const tests = read('reports/tests.json').numTotalTests ?? 0;
const cov = read('coverage/coverage-summary.json').total;
const mut = read('reports/mutation/mutation.json');

let detected = 0;
let valid = 0;
for (const [file, data] of Object.entries(mut.files)) {
  const rel = relative(dir, file).startsWith('..') ? file : relative(dir, file);
  if (!pure.some((p) => rel.replaceAll('\\', '/').includes(p))) continue;
  for (const m of data.mutants) {
    if (m.status === 'Killed' || m.status === 'Timeout') detected += 1;
    if (['Killed', 'Timeout', 'Survived', 'NoCoverage'].includes(m.status)) valid += 1;
  }
}
const round = (n) => Math.round(n * 100) / 100;
console.log(
  JSON.stringify({
    tests,
    lines: round(cov.lines.pct),
    branches: round(cov.branches.pct),
    mutation: valid === 0 ? 0 : round((100 * detected) / valid),
  }),
);
