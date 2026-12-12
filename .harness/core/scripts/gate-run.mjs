#!/usr/bin/env node
// Rule M2 runner: collect facts from the GitHub API for open PRs, call the
// pure decision (merge-gate.mjs), report the merge-gate commit status, and
// turn GitHub auto-merge on or off. Runs from main in the merge-gate
// workflow with the default workflow token. It runs no PR code: it reads
// PR files as git objects only, to check a revert (M8).
// Env: GITHUB_TOKEN, GITHUB_REPOSITORY, AUTO_MERGE, RULE_CHANGES, PR_NUMBERS (optional,
// space separated), DRY_RUN=1 (report decisions, write nothing).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { classify } from './change-class.mjs';
import { decide } from './merge-gate.mjs';

const REPO = process.env.GITHUB_REPOSITORY;
const API = 'https://api.github.com';
const H = {
  authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
  accept: 'application/vnd.github+json',
};
const policy = JSON.parse(readFileSync('.harness/core/policy.json', 'utf8'));
const config = JSON.parse(readFileSync('.harness/config.json', 'utf8'));
const now = new Date();

async function api(path, init = {}) {
  if (process.env.DRY_RUN === '1' && init.method) {
    console.log(`DRY_RUN: ${init.method} ${path} ${init.body ?? ''}`);
    return null;
  }
  const res = await fetch(`${API}${path}`, { ...init, headers: { ...H, ...init.headers } });
  if (!res.ok)
    throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}
async function all(path) {
  const out = [];
  for (let page = 1; ; page += 1) {
    const sep = path.includes('?') ? '&' : '?';
    const batch = await api(`${path}${sep}per_page=100&page=${page}`);
    const items = Array.isArray(batch) ? batch : (batch.check_runs ?? []);
    out.push(...items);
    if (items.length < 100) return out;
  }
}
const graphql = (query, variables) =>
  api('/graphql', { method: 'POST', body: JSON.stringify({ query, variables }) });
const events = async (n) =>
  (await all(`/repos/${REPO}/issues/${n}/events`)).map((e) => ({
    event: e.event,
    label: e.label?.name,
    actor_id: e.actor?.id,
    actor_login: e.actor?.login,
    created_at: e.created_at,
  }));

async function headConfig(sha) {
  const res = await fetch(`${API}/repos/${REPO}/contents/.harness/config.json?ref=${sha}`, {
    headers: { ...H, accept: 'application/vnd.github.raw' },
  });
  return res.ok ? JSON.parse(await res.text()) : {};
}

// M8: the PR head tree must equal the PR base commit with the named commit reverted.
function revertCheck(pr, sha) {
  const git = (...a) => spawnSync('git', a, { encoding: 'utf8' });
  const steps = [
    ['fetch', '-q', 'origin', `pull/${pr.number}/head`, pr.base.sha],
    ['merge-base', '--is-ancestor', sha, pr.base.sha],
    ['checkout', '-q', '--detach', pr.base.sha],
  ];
  for (const step of steps) {
    const r = git(...step);
    if (r.status !== 0) return { ok: false, detail: `revert check: git ${step[0]} failed` };
  }
  const parents = git('rev-list', '--parents', '-n', '1', sha).stdout.trim().split(' ').length - 1;
  const rv = git(
    '-c',
    'user.name=gate',
    '-c',
    'user.email=gate@invalid',
    'revert',
    '--no-commit',
    ...(parents > 1 ? ['-m', '1'] : []),
    sha,
  );
  const tree = git('write-tree').stdout.trim();
  const head = git('rev-parse', `${pr.head.sha}^{tree}`).stdout.trim();
  git('revert', '--abort');
  git('checkout', '-q', '-f', 'main');
  const ok = rv.status === 0 && tree !== '' && tree === head;
  return { ok, detail: ok ? `exact revert of ${sha}` : `not an exact revert of ${sha}` };
}

async function facts(pr) {
  const sha = pr.head.sha;
  const files = (await all(`/repos/${REPO}/pulls/${pr.number}/files`)).map((f) => ({
    filename: f.filename,
    status: f.status,
    additions: f.additions,
    deletions: f.deletions,
    previous_filename: f.previous_filename,
  }));
  const cls = classify(policy, {
    files,
    base_config: config,
    head_config: await headConfig(sha),
    author_id: pr.user.id,
    owner_id: config.owner_github_user_id,
    head_branch: pr.head.ref,
  });
  const m = /^task\/(\d+)-/.exec(pr.head.ref);
  let issue = null;
  if (m) {
    const i = await api(`/repos/${REPO}/issues/${m[1]}`).catch(() => null);
    if (i)
      issue = {
        number: i.number,
        state: i.state,
        user_id: i.user.id,
        user_login: i.user.login,
        labels: i.labels.map((l) => l.name),
        events: await events(i.number),
      };
  }
  const closed = await api(
    `/repos/${REPO}/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=100`,
  );
  // M9 counts automatic merges only: merged PRs by the agent. Owner setup merges do not count.
  const since = (h) =>
    closed.filter(
      (p) =>
        p.merged_at &&
        p.user?.login === config.agent_github_login &&
        now - Date.parse(p.merged_at) < h * 3600e3,
    );
  let loosen7 = 0;
  for (const p of since(24 * 7)) {
    const ev = await events(p.number);
    if (
      ev.some(
        (e) =>
          e.event === 'labeled' &&
          e.label === 'class:loosen' &&
          e.actor_login === 'github-actions[bot]',
      )
    )
      loosen7 += 1;
  }
  const red = (await api(`/repos/${REPO}/issues?labels=main-red&state=open`)).filter(
    (i) => i.user.login === 'github-actions[bot]',
  );
  const rev =
    cls.class === 'revert' ? revertCheck(pr, /-revert-([0-9a-f]{40})$/.exec(pr.head.ref)[1]) : null;
  const checks = (await all(`/repos/${REPO}/commits/${sha}/check-runs`)).map((c) => ({
    name: c.name,
    status: c.status,
    conclusion: c.conclusion,
  }));
  const statuses = (await all(`/repos/${REPO}/commits/${sha}/statuses`)).map((s) => ({
    context: s.context,
    sha,
    state: s.state,
    creator_login: s.creator?.login,
    created_at: s.created_at,
    description: s.description,
  }));
  return {
    now: now.toISOString(),
    pr: {
      number: pr.number,
      author_login: pr.user.login,
      author_id: pr.user.id,
      head_repo: pr.head.repo?.full_name,
      base_repo: REPO,
      head_branch: pr.head.ref,
      head_sha: sha,
      body: pr.body ?? '',
    },
    issue,
    pr_events: await events(pr.number),
    vars: {
      AUTO_MERGE: process.env.AUTO_MERGE ?? '',
      RULE_CHANGES: process.env.RULE_CHANGES ?? '',
    },
    class: cls,
    main_red_open: red.length > 0,
    merged_last_24h: since(24).length,
    loosen_merged_last_7d: loosen7,
    revert_verified: rev ? rev.ok : null,
    revert_detail: rev?.detail,
    checks,
    statuses,
  };
}

const STATE = {
  'auto-merge-on': 'success',
  'owner-setup': 'success',
  wait: 'pending',
  refused: 'failure',
};
async function gate(pr) {
  const f = await facts(pr);
  const d = decide(policy, config, f);
  console.log(
    `PR #${pr.number} ${pr.head.sha.slice(0, 7)} class=${f.class.class}: ${JSON.stringify(d)}`,
  );
  if (f.class.class === 'loosen' && !pr.labels.some((l) => l.name === 'class:loosen')) {
    await api(`/repos/${REPO}/issues/${pr.number}/labels`, {
      method: 'POST',
      body: JSON.stringify({ labels: ['class:loosen'] }),
    });
  }
  const prev = f.statuses.find(
    (s) => s.context === 'merge-gate' && s.creator_login === 'github-actions[bot]',
  );
  const description = `${d.decision}: ${d.reason}`.slice(0, 140);
  if (prev?.state !== STATE[d.decision] || prev?.description !== description) {
    await api(`/repos/${REPO}/statuses/${pr.head.sha}`, {
      method: 'POST',
      body: JSON.stringify({ context: 'merge-gate', state: STATE[d.decision], description }),
    });
    const record = {
      pr_number: pr.number,
      head_sha: pr.head.sha,
      change_class: f.class.class,
      decision: d.decision,
      reason: d.reason,
      m4_verdict: f.statuses.find((x) => x.context === 'rule-review')?.description ?? null,
      timestamp: now.toISOString(),
    };
    const path = `.harness/runs/gate-${pr.number}-${pr.head.sha.slice(0, 7)}-${now.getTime()}.json`;
    await api(`/repos/${REPO}/contents/${path}`, {
      method: 'PUT',
      body: JSON.stringify({
        message: `ledger: gate PR #${pr.number} ${d.decision}`,
        branch: 'harness-ledger',
        content: Buffer.from(`${JSON.stringify(record, null, 2)}\n`).toString('base64'),
      }),
    }).catch((e) => console.error(`::warning::L1 ledger record not written: ${e.message}`));
    if (d.decision === 'refused') {
      const body = `Merge gate (M2) refused this PR.\n\n- Reason code: \`${d.reason}\`\n- Detail: ${String(d.detail).replace(/[`@]/g, '')}\n- Head: ${pr.head.sha}`;
      await api(`/repos/${REPO}/issues/${pr.number}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      });
    }
  }
  if (d.decision === 'auto-merge-on' && !pr.auto_merge) {
    await graphql(
      'mutation($id:ID!,$m:PullRequestMergeMethod!){enablePullRequestAutoMerge(input:{pullRequestId:$id,mergeMethod:$m}){clientMutationId}}',
      { id: pr.node_id, m: policy.merge_method.toUpperCase() },
    );
  } else if (d.decision === 'refused' && pr.auto_merge) {
    await graphql(
      'mutation($id:ID!){disablePullRequestAutoMerge(input:{pullRequestId:$id}){clientMutationId}}',
      { id: pr.node_id },
    );
  }
}

const wanted = (process.env.PR_NUMBERS ?? '').split(/\s+/).filter(Boolean).map(Number);
const open = await all(`/repos/${REPO}/pulls?state=open&base=main`);
let failed = 0;
for (const pr of open.filter((p) => wanted.length === 0 || wanted.includes(p.number))) {
  await gate(pr).catch((e) => {
    failed += 1;
    console.error(`::error::merge gate: PR #${pr.number}: ${e.message}`);
  });
}
process.exit(failed > 0 ? 1 : 0);
