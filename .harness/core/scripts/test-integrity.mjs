#!/usr/bin/env node
// Rule V2: classify the test change of a PR.
// Tier A (no human): the PR only adds test files or lines.
// Tier B (owner approval): the PR deletes or changes lines in tests/,
// or changes or deletes a file in fixtures/.
// Exit 0 = no test change or Tier A. Exit 3 = Tier B. Other = error.
// Usage: node scripts/test-integrity.mjs <base-sha> <head-sha> [repo-dir]
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const [base, head, dir = '.'] = process.argv.slice(2);
const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });

const reasons = [];
const removed = [];
const status = git('diff', '--name-status', '--no-renames', `${base}...${head}`);
for (const line of status.split('\n').filter(Boolean)) {
  const [code, file] = line.split('\t');
  if (file.startsWith('fixtures/') && code !== 'A') reasons.push(`${code} ${file}`);
}
const patch = git('diff', '--unified=0', '--no-renames', `${base}...${head}`, '--', 'tests/');
let current = '';
for (const line of patch.split('\n')) {
  if (line.startsWith('--- ')) continue;
  if (line.startsWith('+++ ')) {
    current = line.slice(6);
    continue;
  }
  if (line.startsWith('-')) removed.push(`${current}: ${line.slice(1).trim()}`);
}
if (removed.length > 0) reasons.push(`${removed.length} removed or changed line(s) in tests/`);

const summary = process.env.GITHUB_STEP_SUMMARY;
const out = (s) => {
  console.log(s);
  if (summary) appendFileSync(summary, `${s}\n`);
};

if (reasons.length === 0) {
  out('V2: Tier A or no test change. No owner approval needed.');
  process.exit(0);
}
out('## V2: Tier B test change. The owner must approve the head commit.');
for (const r of reasons) out(`- ${r}`);
if (removed.length > 0) {
  out('\nRemoved or changed lines:\n```');
  for (const r of removed.slice(0, 200)) out(r);
  out('```');
}
process.exit(3);
