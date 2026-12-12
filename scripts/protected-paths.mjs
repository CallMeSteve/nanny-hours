#!/usr/bin/env node
// Rule S3: a PR that changes a protected path fails until the owner
// approves the head commit.
// Usage: node scripts/protected-paths.mjs <files.txt> <reviews.json> <head-sha> <owner-id>
//   files.txt: one changed path for each line (old and new names).
//   reviews.json: the GitHub "list reviews" response.
import { readFileSync } from 'node:fs';

// Keep this list the same as .github/CODEOWNERS.
export const PROTECTED =
  /^(\.github\/|CODEOWNERS$|\.harness\/|DECISIONS\.md$|scripts\/|package\.json$|package-lock\.json$|tsconfig[^/]*\.json$|eslint\.config\.|\.prettierrc|\.prettierignore$|vitest\.config\.|stryker\.config\.|\.gitleaks\.toml$|tests\/setup\.ts$)/;

const [filesPath, reviewsPath, head, ownerId] = process.argv.slice(2);
const files = readFileSync(filesPath, 'utf8').split('\n').filter(Boolean);
const hits = [...new Set(files.filter((f) => PROTECTED.test(f)))].sort();
if (hits.length === 0) {
  console.log('S3 PASS: the PR changes no protected path.');
  process.exit(0);
}
const reviews = JSON.parse(readFileSync(reviewsPath, 'utf8'));
const owner = reviews.filter(
  (r) => String(r.user?.id) === String(ownerId) && r.state !== 'COMMENTED',
);
const last = owner[owner.length - 1];
if (last && last.state === 'APPROVED' && last.commit_id === head) {
  console.log(`S3 PASS: protected paths changed; the owner approved head commit ${head}.`);
  process.exit(0);
}
console.error(
  `::error::S3 FAIL: protected paths changed (${hits.join(' ')}) and the owner (user ID ${ownerId}) has not approved head commit ${head}.`,
);
process.exit(1);
