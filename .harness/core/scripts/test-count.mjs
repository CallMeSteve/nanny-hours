#!/usr/bin/env node
// Rule V1: zero discovered tests is a failure.
// Reads the Vitest JSON report and prints the test count.
// Usage: node .harness/core/scripts/test-count.mjs <vitest-report.json>
import { readFileSync } from 'node:fs';

const path = process.argv[2];
let report;
try {
  report = JSON.parse(readFileSync(path, 'utf8'));
} catch (e) {
  console.error(`::error::V1 FAIL: no test report at ${path}: ${e.message}`);
  process.exit(2);
}
const total = report.numTotalTests ?? 0;
const failed = report.numFailedTests ?? 0;
if (total === 0) {
  console.error('::error::V1 FAIL: CI discovered zero tests.');
  process.exit(1);
}
console.log(`tests=${total} failed=${failed}`);
process.exit(failed === 0 && report.success !== false ? 0 : 1);
