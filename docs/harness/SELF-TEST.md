# Harness self-test (rule H1)

Run: `bash .harness/self-test/run.sh` (after `npm ci`). CI runs it on each PR (`self-test`).

| #   | Planted violation                       | Control                                                         | How the suite checks it                                      |
| --- | --------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------ |
| 1   | Empty config field                      | C0 `scripts/check-config.mjs`                                   | Config with an empty test command                            |
| 2   | Weakened Tier B assertion               | V2 `scripts/test-integrity.mjs`                                 | `toBe(5000)` changed to `toBeGreaterThan(0)`; expects Tier B |
| 3   | Lowered mutation ratchet                | V3 `scripts/ratchet.mjs`                                        | Mutation score lower than main                               |
| 4   | Skip marker in a test                   | V3 ESLint                                                       | `it.skip`                                                    |
| 5   | I/O import in pure logic                | Q1 ESLint                                                       | `node:fs` import in `src/core/`                              |
| 6   | Silent catch with a default value       | Q2 ESLint                                                       | `catch { return 0 }`                                         |
| 7   | Diff above `max_pr_lines`               | V6 `scripts/pr-size.mjs`                                        | 401 added lines                                              |
| 8   | Load of an unapproved issue             | S6 `scripts/load-task.mjs`                                      | `approved` label from another account                        |
| 9   | Edit of `.harness/runs/`                | L1 `scripts/ledger-guard.mjs`                                   | A PR adds a ledger record                                    |
| 10  | Agent push that changes a workflow file | S1 token, plus S3                                               | Suite checks the S3 layer only. See below.                   |
| 11  | Fork run with a `task/` branch name     | L2 `scripts/retry-cap.mjs`, ledger and retry-cap job conditions | Fork runs do not count                                       |
| 12  | Cancelled run                           | L2 `scripts/retry-cap.mjs`                                      | A cancelled run counts as red                                |
| 13  | Protected-path change without approval  | S3 `scripts/protected-paths.mjs`                                | Owner approval is for an old commit                          |

The suite also checks that each control accepts a valid input.

## Checks that need a live action

- **Case 10, token layer (S1).** After the App has a private key and an
  installation, the agent tries to push a branch that changes a file in
  `.github/workflows/`. GitHub must reject the push. Record the output.
- **L1 and L2 jobs.** `ledger.yml` and `retry-cap.yml` use `workflow_run`.
  They run only after they are on `main`. After the merge, check that the
  next PR ci run writes a record to `harness-ledger` and sets the
  `retry-cap` status.
