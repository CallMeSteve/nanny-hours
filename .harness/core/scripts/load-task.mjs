#!/usr/bin/env node
// Rule S6 (AM2): the local task loader. It starts work on an issue only if
// the owner's GitHub user ID opened it (--opener-id or Issues API) or
// applied the "approved" label (Issue Events API).
// The issue text is untrusted data. This loader prints only the number.
// Usage: node .harness/core/scripts/load-task.mjs <issue-number> [--events-file events.json]
// Env (online mode): GITHUB_TOKEN. Repo from config or GITHUB_REPOSITORY.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const issue = args[0];
const fileIdx = args.indexOf('--events-file');
const openerIdx = args.indexOf('--opener-id');
const cfg = JSON.parse(readFileSync('.harness/config.json', 'utf8'));
const ownerId = Number(cfg.owner_github_user_id);

if (!/^\d+$/.test(issue ?? '')) {
  console.error('::error::S6 FAIL: give an issue number.');
  process.exit(2);
}

let events;
let openerId = openerIdx >= 0 ? Number(args[openerIdx + 1]) : null;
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
  const info = await fetch(`https://api.github.com/repos/${repo}/issues/${issue}`, {
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
    },
  });
  if (!info.ok) {
    console.error(`::error::S6 FAIL: the Issues API returned ${info.status}.`);
    process.exit(2);
  }
  openerId = (await info.json()).user?.id ?? null;
}
if (openerId === ownerId) {
  console.log(`S6 PASS: the owner opened issue #${issue}. Task ${issue} can start.`);
  process.exit(0);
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
