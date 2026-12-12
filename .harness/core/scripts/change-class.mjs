#!/usr/bin/env node
// Rule M3: give a PR exactly one change class.
//   product: no rule path and no core path (added tests and fixtures are allowed).
//   tighten: only rule paths, and each change is provably stricter.
//   loosen:  any other change to a rule path. M4 and M5 apply.
//   revert:  branch task/<issue>-revert-<40-hex sha>. The merge gate checks it (M8).
//   core:    any change to a core path. Refused, except a PR by the owner
//            (a new harness version, installed with one setup merge, M6).
// A PR that mixes product paths with a loosen change is refused.
// Usage: node change-class.mjs <policy.json> <facts.json>
//   facts: { files: [{filename, status, additions, deletions, previous_filename}],
//            base_config, head_config, author_id, owner_id, head_branch }
// Prints one JSON line. Exit 0 = allowed class. Exit 1 = refused. Exit 2 = bad input.
import { readFileSync } from 'node:fs';

export function classify(policy, facts) {
  const under = (list, f) => list.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p));
  const names = facts.files.flatMap((f) =>
    f.previous_filename ? [f.filename, f.previous_filename] : [f.filename],
  );
  const reasons = [];
  if (/^task\/\d+-revert-[0-9a-f]{40}$/.test(facts.head_branch ?? '')) {
    return { class: 'revert', allowed: true, reasons: ['revert branch; the gate checks it'] };
  }
  const core = names.filter((f) => under(policy.core_paths, f));
  if (core.length > 0) {
    const owner = String(facts.author_id) === String(facts.owner_id);
    return {
      class: 'core',
      allowed: owner,
      reasons: [
        `core paths: ${[...new Set(core)].join(' ')}`,
        owner ? 'owner PR (setup merge)' : 'core-locked',
      ],
    };
  }
  let product = 0;
  let loosen = 0;
  let tighten = 0;
  for (const f of facts.files) {
    const p = f.filename;
    const rule =
      under(policy.rule_paths, p) ||
      (f.previous_filename && under(policy.rule_paths, f.previous_filename));
    if (!rule) {
      product += 1;
      continue;
    }
    let strict = false;
    if (p.startsWith('tests/') && p !== 'tests/setup.ts') {
      strict = f.status !== 'renamed' && f.status !== 'removed' && Number(f.deletions) === 0;
    } else if (p.startsWith('fixtures/')) {
      strict = f.status === 'added';
    } else if (p === '.harness/config.json') {
      strict = configTightens(
        policy.tighten_directions,
        facts.base_config,
        facts.head_config,
        reasons,
      );
    }
    if (strict) tighten += 1;
    else {
      loosen += 1;
      reasons.push(`loosen: ${f.status} ${p} (+${f.additions}/-${f.deletions})`);
    }
  }
  if (product > 0 && loosen > 0) {
    return {
      class: 'mixed',
      allowed: false,
      reasons: ['mixed: product paths with a loosen change', ...reasons],
    };
  }
  if (loosen > 0) return { class: 'loosen', allowed: true, reasons };
  if (product > 0)
    return {
      class: 'product',
      allowed: true,
      reasons: tighten ? [`${tighten} added test or fixture file(s)`] : [],
    };
  if (tighten > 0) return { class: 'tighten', allowed: true, reasons };
  return { class: 'product', allowed: true, reasons: ['no changed files'] };
}

function flat(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj ?? {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, key, out);
    else out[key] = JSON.stringify(v);
  }
  return out;
}

function configTightens(directions, base, head, reasons) {
  const a = flat(base);
  const b = flat(head);
  let ok = true;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (a[key] === b[key]) continue;
    const dir = directions[key];
    const before = Number(a[key]);
    const after = Number(b[key]);
    const tighter = dir === 'down' ? after < before : dir === 'up' ? after > before : false;
    if (!dir || Number.isNaN(before) || Number.isNaN(after) || !tighter) {
      reasons.push(`loosen: config ${key} ${a[key]} -> ${b[key]}`);
      ok = false;
    }
  }
  return ok;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [policyPath, factsPath] = process.argv.slice(2);
  if (!policyPath || !factsPath) {
    console.error('::error::M3: usage: change-class.mjs <policy.json> <facts.json>');
    process.exit(2);
  }
  const result = classify(
    JSON.parse(readFileSync(policyPath, 'utf8')),
    JSON.parse(readFileSync(factsPath, 'utf8')),
  );
  console.log(JSON.stringify(result));
  if (!result.allowed) {
    console.error(`::error::M3 REFUSED: class ${result.class}. ${result.reasons.join('; ')}`);
    process.exit(1);
  }
  console.log(`M3: class ${result.class}. ${result.reasons.join('; ')}`);
}
