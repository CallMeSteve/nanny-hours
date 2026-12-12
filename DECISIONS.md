# Decisions

The owner approves each line. One decision for each line.

- 2026-12-11: Tech stack is TypeScript on Node.js.
- 2026-12-11: Mode is LITE, plus two FULL rules: (1) raw records never change; (2) the same input gives the same hours and the same pay.
- 2026-12-11: Signals are the nanny's own report, home camera events, and car trip records. A manual entry covers a trip that has no car record.
- 2026-12-11: The system does not infer the number of children from the day of the week. It uses signals only.
- 2026-12-11: One flat pay rate. The number of children and the place do not change it.
- 2026-12-12: Repository is public, so that branch protection works on GitHub Free. The repository names no person, place, device, or vendor account of the family.
- 2026-12-11: Fixtures, logs, and prompts to outside models hold synthetic data only.
- 2026-12-12: The owner confirmed the key invariants in `.harness/invariants.md`.
- 2026-12-12: max_run_minutes is 30. The owner can change it.
- 2026-12-12: The agent identity is the GitHub App `nanny-hours-agent` (App ID 6177729), installed on this repository only.
- 2026-12-12: The protected-paths check uses the `pull_request` trigger, because GitHub blocks `pull_request_target` on public repositories by default. The check reads only API facts, and the agent cannot change workflow files.
- 2026-12-12: Rule V2 shows the changed and removed test lines in the job summary of the `test-integrity` check, not in a PR comment. A comment needs a write token in a job that reads PR content.
- 2026-12-12: Tests and mutation tests run in a container with `--network none` (rule V5).
- 2026-12-12: Rule L1 write protection: the `harness-ledger` branch gets branch protection that blocks force pushes and deletion. GitHub Free cannot limit who pushes to a branch of a personal repository. No control reads the ledger.
- 2026-12-12: Rule L2 sets the commit status `retry-cap` on the PR head commit from a `workflow_run` job on main. The agent App has no Commit statuses permission, so it cannot set this status.
- 2026-12-12: The owner chose the no-approval variant (AM2). No human approves or reviews PRs. The `change-class` check (M3) replaces the protected-paths check. Judge scripts and the self-test moved to `.harness/core/` (locked core, M6).
- 2026-12-12: A product PR may add new test and fixture files. Only a product PR with a loosen change is refused as mixed (M3).
- 2026-12-12: The rule-change review (M4) runs on the owner's PC with a signed-in model CLI, not with an API key in GitHub. It reports a `rule-review` commit status from a separate reviewer App.
