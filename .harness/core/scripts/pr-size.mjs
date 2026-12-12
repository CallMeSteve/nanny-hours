#!/usr/bin/env node
// Rule V6: a PR with more than max_pr_lines changed lines fails.
// Lock files do not count.
// Usage: node .harness/core/scripts/pr-size.mjs <config.json> <base-sha> <head-sha> [repo-dir]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [configPath, base, head, dir = '.'] = process.argv.slice(2);
if (!configPath || !base || !head) {
  console.error(
    '::error::V6 FAIL: usage: pr-size.mjs <config.json> <base-sha> <head-sha> [repo-dir]',
  );
  process.exit(2);
}
const max = JSON.parse(readFileSync(configPath, 'utf8')).limits.max_pr_lines;
const LOCK = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$/;

const out = execFileSync('git', ['-C', dir, 'diff', '--numstat', `${base}...${head}`], {
  encoding: 'utf8',
});
let total = 0;
for (const line of out.split('\n').filter(Boolean)) {
  const [add, del, file] = line.split('\t');
  if (LOCK.test(file)) continue;
  // Binary files show "-". Count each one as 1 line.
  total += (add === '-' ? 1 : Number(add)) + (del === '-' ? 0 : Number(del));
}
if (total > max) {
  console.error(
    `::error::V6 FAIL: the PR changes ${total} lines; the limit is ${max} (lock files excluded).`,
  );
  process.exit(1);
}
console.log(`V6 PASS: the PR changes ${total} lines; the limit is ${max}.`);
