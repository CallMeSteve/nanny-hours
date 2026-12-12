#!/usr/bin/env node
// Rule M2: merge gate. Pure decision on facts that the gate workflow
// collects from the GitHub API. It runs from main and runs no PR code.
// Decisions: auto-merge-on, refused, wait (a check is still running or
// the loosen waiting period runs), owner-setup (a PR by the owner: the
// owner merges it by hand, the gate does not turn on auto-merge).
// Usage: node merge-gate.mjs <policy.json> <config.json> <facts.json>
// Prints one JSON line: { decision, reason, detail }.
import { readFileSync } from 'node:fs';

const HOUR = 3600 * 1000;

export function decide(policy, config, f) {
  const out = (decision, reason, detail = '') => ({ decision, reason, detail });
  const refuse = (reason, detail) => out('refused', reason, detail);
  const now = Date.parse(f.now);
  const pr = f.pr;

  if (String(pr.author_id) === String(config.owner_github_user_id)) {
    return out('owner-setup', 'owner-pr', 'The owner opened this PR. The owner merges it by hand.');
  }
  if (pr.author_login !== config.agent_github_login) return refuse('not-agent', pr.author_login);
  if (pr.head_repo !== pr.base_repo) return refuse('fork', pr.head_repo);
  const m = /^task\/(\d+)-/.exec(pr.head_branch ?? '');
  if (!m) return refuse('branch', pr.head_branch);
  const issueNo = Number(m[1]);
  const linked = new RegExp(`#${issueNo}(?!\\d)`).test(pr.body ?? '');
  if (!linked || !f.issue || f.issue.number !== issueNo)
    return refuse('issue-not-linked', `#${issueNo}`);
  const owner = String(config.owner_github_user_id);
  const isRevert = f.class?.class === 'revert';
  const approved =
    String(f.issue.user_id) === owner ||
    f.issue.events.some(
      (e) => e.event === 'labeled' && e.label === 'approved' && String(e.actor_id) === owner,
    ) ||
    (isRevert &&
      f.issue.labels?.includes('main-red') &&
      f.issue.user_login === 'github-actions[bot]');
  if (!approved) return refuse('issue-not-approved', `#${issueNo}`);
  if (onHold(f.pr_events ?? [], owner)) return refuse('hold', 'The owner applied the hold label.');
  if (f.vars?.AUTO_MERGE !== 'on')
    return refuse('auto-merge-off', `AUTO_MERGE=${f.vars?.AUTO_MERGE ?? ''}`);
  if (!f.class || !f.class.allowed)
    return refuse(`class-${f.class?.class ?? 'missing'}`, f.class?.reasons?.join('; '));
  if (f.class.class === 'core')
    return refuse('core-locked', 'The agent cannot change the core (M6).');

  if (isRevert) {
    if (f.revert_verified !== true) return refuse('revert-not-verified', f.revert_detail ?? '');
  } else {
    if (f.main_red_open)
      return refuse('main-red', 'main is red. Only a verified revert can merge.');
    if (f.merged_last_24h >= policy.max_auto_merges_per_day) {
      return refuse('daily-limit', `${f.merged_last_24h} merges in 24 hours`);
    }
  }

  if (f.class.class === 'loosen') {
    if (f.vars?.RULE_CHANGES !== 'on')
      return refuse('rule-changes-off', `RULE_CHANGES=${f.vars?.RULE_CHANGES ?? ''}`);
    const v = verdict(policy, f.statuses ?? [], pr.head_sha);
    if (!v.ok) return refuse('rule-review', v.detail);
    if (f.loosen_merged_last_7d >= policy.max_loosen_merges_per_week) {
      return refuse('weekly-limit', `${f.loosen_merged_last_7d} loosen merges in 7 days`);
    }
    const ready = Date.parse(v.at) + policy.loosen_wait_hours * HOUR;
    if (!(now >= ready))
      return out(
        'wait',
        'loosen-wait',
        `The waiting period ends ${new Date(ready).toISOString()}.`,
      );
  }

  const c = checks(policy, f);
  if (c.failed.length > 0) return refuse('checks-failed', c.failed.join(' '));
  if (c.pending.length > 0) return out('wait', 'checks-pending', c.pending.join(' '));
  return out('auto-merge-on', `class-${f.class.class}`, 'All gate conditions are true.');
}

// The hold label counts while the owner's last hold event is "labeled".
// The agent cannot clear a hold by removing the label.
function onHold(events, owner) {
  const own = events.filter((e) => e.label === 'hold' && String(e.actor_id) === owner);
  return own.length > 0 && own[own.length - 1].event === 'labeled';
}

// M4: the latest rule-review status on the head commit, from the reviewer
// identity only. Pass = state success and description "pass risk=low|medium".
function verdict(policy, statuses, sha) {
  if (!policy.rule_reviewer_login) return { ok: false, detail: 'no rule reviewer is set up' };
  const mine = statuses
    .filter(
      (s) =>
        s.context === 'rule-review' &&
        s.sha === sha &&
        s.creator_login === policy.rule_reviewer_login,
    )
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const last = mine[mine.length - 1];
  if (!last) return { ok: false, detail: 'no verdict for the head commit' };
  if (last.state !== 'success' || !/^pass risk=(low|medium)\b/.test(last.description ?? '')) {
    return { ok: false, detail: `verdict: ${last.state} ${last.description ?? ''}` };
  }
  return { ok: true, at: last.created_at };
}

function checks(policy, f) {
  const failed = [];
  const pending = [];
  const ok = new Set(['success', 'skipped', 'neutral']);
  for (const name of policy.required_checks) {
    const runs = (f.checks ?? []).filter((c) => c.name === name);
    if (runs.length === 0) pending.push(`${name}:missing`);
    else if (runs.some((c) => c.status !== 'completed')) pending.push(`${name}:running`);
    else if (!runs.every((c) => ok.has(c.conclusion)))
      failed.push(`${name}:${runs.map((c) => c.conclusion).join(',')}`);
  }
  for (const name of policy.required_statuses ?? []) {
    const s = (f.statuses ?? []).filter((x) => x.context === name && x.sha === f.pr.head_sha);
    const last = s.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)).at(-1);
    if (!last || last.state === 'pending') pending.push(`${name}:${last ? 'pending' : 'missing'}`);
    else if (last.state !== 'success') failed.push(`${name}:${last.state}`);
  }
  return { failed, pending };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [p, c, x] = process.argv.slice(2).map((path) => JSON.parse(readFileSync(path, 'utf8')));
  console.log(JSON.stringify(decide(p, c, x)));
}
