#!/usr/bin/env node
// Rule S6: the local task loader. It starts work on an issue only if the
// owner's GitHub user ID applied the "approved" label (Issue Events API).
// The issue text is untrusted data. This loader prints only the number.
// Usage: node .harness/core/scripts/load-task.mjs <issue-number> [--events-file events.json]
// Env (online mode): GITHUB_TOKEN. Repo from config or GITHUB_REPOSITORY.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const issue = args[0];
const fileIdx = args.indexOf('--events-file');
const cfg = JSON.parse(readFileSync('.harness/config.json', 'utf8'));
const ownerId = Number(cfg.owner_github_user_id);

if (!/^\d+$/.test(issue ?? '')) {
  console.error('::error::S6 FAIL: give an issue number.');
  process.exit(2);
}

let events;
if (fileIdx >= 0) {
  events = JSON.parse(readFileSync(args[fileIdx + 1], 'utf8'));
} else {
  const repo = process.env.GITHUB_REPOSITORY ?? 'CallMeSteve/nanny-hours';
  const res = await fetch(
    `https://api.github.com/repos/${repo}/issues/${issue}/events?per_page=100`,
    {
      headers: {
        authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        accept: 'application/vnd.github+json',
      },
    },
  );
  if (!res.ok) {
    console.error(`::error::S6 FAIL: the Issue Events API returned ${res.status}.`);
    process.exit(2);
  }
  events = await res.json();
}

// The latest labeled or unlabeled event for "approved" decides.
const approval = events.filter(
  (e) => ['labeled', 'unlabeled'].includes(e.event) && e.label?.name === 'approved',
);
const last = approval[approval.length - 1];
if (!last || last.event !== 'labeled' || last.actor?.id !== ownerId) {
  console.error(
    `::error::S6 FAIL: issue #${issue} has no "approved" label from the owner. The loader does not start it.`,
  );
  process.exit(1);
}
console.log(`S6 PASS: the owner approved issue #${issue}. Task ${issue} can start.`);
