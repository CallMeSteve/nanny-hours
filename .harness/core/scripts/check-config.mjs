#!/usr/bin/env node
// Rule C0: stop with a non-zero exit code if the harness config is
// missing or a required field is empty.
// Usage: node .harness/core/scripts/check-config.mjs [path/to/config.json]
import { readFileSync } from 'node:fs';

const path = process.argv[2] ?? '.harness/config.json';
const problems = [];

let cfg;
try {
  cfg = JSON.parse(readFileSync(path, 'utf8'));
} catch (e) {
  console.error(`::error::C0 FAIL: cannot read ${path}: ${e.message}`);
  process.exit(2);
}

const str = (v) => typeof v === 'string' && v.trim() !== '';
const posInt = (v) => Number.isSafeInteger(v) && v > 0;
const get = (p) => p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), cfg);

for (const f of [
  'harness_version',
  'project_name',
  'tech_stack',
  'commands.format_check',
  'commands.lint',
  'commands.typecheck',
  'commands.test',
  'commands.mutation_test',
  'invariants_test_path',
  'owner_github_user_id',
  'agent_github_login',
]) {
  if (!str(get(f))) problems.push(`${f} is empty`);
}
if (!['public', 'private'].includes(cfg.repo_visibility)) {
  problems.push('repo_visibility must be "public" or "private"');
}
if (
  !Array.isArray(cfg.pure_logic_paths) ||
  cfg.pure_logic_paths.length === 0 ||
  !cfg.pure_logic_paths.every(str)
) {
  problems.push('pure_logic_paths is empty');
}
for (const f of ['max_pr_lines', 'reviewer_line_trigger', 'max_red_ci_runs', 'max_run_minutes']) {
  if (!posInt(get(`limits.${f}`))) problems.push(`limits.${f} must be a positive whole number`);
}
if (!/^\d+$/.test(String(cfg.owner_github_user_id ?? ''))) {
  problems.push('owner_github_user_id must be a numeric GitHub user ID');
}

if (problems.length > 0) {
  for (const p of problems) console.error(`::error::C0 FAIL: ${path}: ${p}`);
  process.exit(1);
}
console.log(`C0 PASS: ${path} has all required fields.`);
