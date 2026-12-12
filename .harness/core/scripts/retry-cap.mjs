#!/usr/bin/env node
// Rule L2: computed retry cap. Nothing is stored.
// Count = runs of the "ci" workflow that are not success, for branches
// task/<id>-*, from this repository, after the latest retry-reset label
// that the owner applied on issue <id>. A cancelled run counts as red.
// A flaky run (its flake-report job succeeded) does not count.
// Usage: node .harness/core/scripts/retry-cap.mjs <config.json> <owner/repo> <branch> [--offline <data.json>]
//   Offline data (for the self-test): { events: [...], runs: [...], jobs: { <run_id>: [...] } }
// Env: GITHUB_TOKEN. Prints JSON: { task, count, max, capped, reset_at }.
import { readFileSync } from 'node:fs';

const [configPath, repo, branch, flag, offlinePath] = process.argv.slice(2);
const offline = flag === '--offline' ? JSON.parse(readFileSync(offlinePath, 'utf8')) : null;
const cfg = JSON.parse(readFileSync(configPath, 'utf8'));
const token = process.env.GITHUB_TOKEN;

const api = async (path) => {
  const res = await fetch(`https://api.github.com/${path}`, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
    },
  });
  if (!res.ok) {
    console.error(`::error::L2 FAIL: GET ${path} returned ${res.status}.`);
    process.exit(2);
  }
  return res.json();
};

const pages = async (path, key) => {
  const all = [];
  for (let page = 1; page <= 50; page += 1) {
    const sep = path.includes('?') ? '&' : '?';
    const body = await api(`${path}${sep}per_page=100&page=${page}`);
    const items = key ? body[key] : body;
    all.push(...items);
    if (items.length < 100) break;
  }
  return all;
};

const m = /^task\/(\d+)-/.exec(branch ?? '');
if (!m) {
  console.log(
    JSON.stringify({ task: null, count: 0, max: cfg.limits.max_red_ci_runs, capped: false }),
  );
  process.exit(0);
}
const task = m[1];
const ownerId = Number(cfg.owner_github_user_id);

const events = offline ? offline.events : await pages(`repos/${repo}/issues/${task}/events`);
const resets = events.filter(
  (e) => e.event === 'labeled' && e.label?.name === 'retry-reset' && e.actor?.id === ownerId,
);
const resetAt = resets.length ? resets[resets.length - 1].created_at : null;

const runs = offline
  ? offline.runs
  : await pages(`repos/${repo}/actions/workflows/ci.yml/runs?event=pull_request`, 'workflow_runs');
let count = 0;
for (const r of runs) {
  if (!new RegExp(`^task/${task}-`).test(r.head_branch ?? '')) continue;
  if (r.head_repository?.full_name !== repo) continue;
  if (r.status !== 'completed') continue;
  if (resetAt && r.created_at <= resetAt) continue;
  if (r.conclusion === 'success') continue;
  const jobs = offline
    ? (offline.jobs[r.id] ?? [])
    : await pages(`repos/${repo}/actions/runs/${r.id}/jobs`, 'jobs');
  if (jobs.some((j) => j.name === 'flake-report' && j.conclusion === 'success')) continue;
  count += 1;
}
const max = cfg.limits.max_red_ci_runs;
console.log(
  JSON.stringify({ task: Number(task), count, max, capped: count >= max, reset_at: resetAt }),
);
