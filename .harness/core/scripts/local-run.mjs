#!/usr/bin/env node
// Local runner. Runs the config gate (C0) and then each configured check.
// It stops the whole run after limits.max_run_minutes (rule S2).
// Usage: node .harness/core/scripts/local-run.mjs
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const run = (cmd) =>
  new Promise((resolve) => {
    const child = spawn(cmd, { shell: true, stdio: 'inherit' });
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });

const gate = await run('node .harness/core/scripts/check-config.mjs .harness/config.json');
if (gate !== 0) process.exit(gate);

const cfg = JSON.parse(readFileSync('.harness/config.json', 'utf8'));
const limitMs = cfg.limits.max_run_minutes * 60_000;
const timer = setTimeout(() => {
  console.error(
    `::error::S2 FAIL: the run took more than ${cfg.limits.max_run_minutes} minutes. Stopped.`,
  );
  process.exit(124);
}, limitMs);
timer.unref();

for (const name of ['format_check', 'lint', 'typecheck', 'test', 'mutation_test']) {
  console.log(`\n== ${name}: ${cfg.commands[name]}`);
  const code = await run(cfg.commands[name]);
  console.log(`== ${name}: exit ${code}`);
  if (code !== 0) process.exit(code);
}
console.log('\nAll checks passed.');
