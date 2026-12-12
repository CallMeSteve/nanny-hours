#!/usr/bin/env node
// Rule L1: a PR that touches .harness/runs/ fails.
// Usage: node .harness/core/scripts/ledger-guard.mjs <base-sha> <head-sha> [repo-dir]
import { execFileSync } from 'node:child_process';

const [base, head, dir = '.'] = process.argv.slice(2);
const files = execFileSync(
  'git',
  ['-C', dir, 'diff', '--name-only', '--no-renames', `${base}...${head}`],
  {
    encoding: 'utf8',
  },
)
  .split('\n')
  .filter((f) => f.startsWith('.harness/runs/'));
if (files.length > 0) {
  console.error(
    `::error::L1 FAIL: the PR changes ${files.join(', ')}. Only the ledger job writes there.`,
  );
  process.exit(1);
}
console.log('L1 PASS: the PR does not touch .harness/runs/.');
