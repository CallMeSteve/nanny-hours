#!/usr/bin/env node
// Rule V3: test count, line and branch coverage, and mutation score on
// pure logic must not decrease relative to main.
// Usage: node .harness/core/scripts/ratchet.mjs <base-metrics.json> <head-metrics.json>
import { readFileSync } from 'node:fs';

const [basePath, headPath] = process.argv.slice(2);
const base = JSON.parse(readFileSync(basePath, 'utf8'));
const head = JSON.parse(readFileSync(headPath, 'utf8'));

let fail = false;
for (const k of ['tests', 'lines', 'branches', 'mutation']) {
  const b = Number(base[k]);
  const h = Number(head[k]);
  if (!Number.isFinite(h) || h < b) {
    console.error(`::error::V3 FAIL: ${k} decreased: main ${b}, PR ${h}.`);
    fail = true;
  } else {
    console.log(`V3 PASS: ${k}: main ${b}, PR ${h}.`);
  }
}
process.exit(fail ? 1 : 0);
