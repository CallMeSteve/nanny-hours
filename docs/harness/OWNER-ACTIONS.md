# Build step 1: owner actions

Spec v0.3.1, Part 3 and Part 5 step 1. Only the owner can do these actions.
After each action, run `.harness/core/scripts/verify-lockdown.sh` on your PC.
Step 1 is complete when the script exits with code 0.

## A. Repository visibility (rule S3)

- Fact (checked 2026-12-12): GitHub Free gives no branch protection on a
  private repository.
- Owner decision (2026-12-12): make the repository public.
- Action: Settings > General > Danger Zone > Change visibility > Public.
- Effect: anyone can read all code, all PRs, and all commit history.
  Rule S5 (synthetic data only) is now critical. Do not name a person,
  a place, a device, or a vendor account of the family in the repository.

## B. Agent identity (rule S1)

- Fact: the Claude cloud session pushes with your own account
  (`CallMeSteve`). That account is an admin. Rule S1 forbids this.
- Second effect: GitHub does not let a person approve a PR that the same
  person opened. With code-owner review required, you cannot approve a PR
  that Claude opens with your account.
- Action: create a separate agent identity. Two options:
  1. A GitHub App, installed on this repository only, with
     `Contents: Read and write`, `Pull requests: Read and write`,
     `Metadata: Read`. No other permission. (Recommended.)
  2. A second GitHub account (a "machine user"), invited to this
     repository with the Write role, not Admin.
- Do not give the agent identity these permissions: Workflows, Actions,
  Administration, Secrets, Variables, Checks, Commit statuses, Issues.
- Write the agent login into `agent_github_login` in `.harness/config.json`.

### B2. After the App exists (App ID 6177729, created 2026-12-12)

1. App settings > Private keys > Generate a private key. Keep the `.pem`
   file outside the repository. Do not send it to a chat.
2. App settings > Install App > CallMeSteve > Only select repositories >
   `nanny-hours`.
3. Give the key to the agent sandbox only (for example, a file that only
   the sandbox container mounts). The agent makes a short-life
   installation token from it for each run.
4. Run `.harness/core/scripts/verify-lockdown.sh`. It checks the App
   permissions and that the App is installed on this repository only.

## C. Sandbox (rule S2)

- The agent runs in a container or virtual machine with no access to your
  home folder, SSH or GPG keys, cloud CLIs, or browser sessions.
- A Claude cloud session already runs in an isolated container.
- If the agent runs on your PC: use a container (for example Docker) that
  mounts only a clone of this repository and holds only the agent token.
- Give a value for `max_run_minutes` (maximum minutes for one agent run).

## D. Branch protection on `main` (rule S3, AM2 version: no approvals)

Settings > Branches > Add branch protection rule > Branch name `main`:

- Require a pull request before merging: on.
  - Require approvals: 0. Require review from Code Owners: off.
    (No human approves PRs. The change-class check and the merge gate
    decide which controls apply.)
- Require status checks to pass before merging: on.
  - Require branches to be up to date before merging: on.
  - Required checks: `change-class`, `privacy-scan`, `ci`, `pr-size`,
    `test-integrity`, `ratchets`, `regression-proof`, `retry-cap`, `self-test`,
    and later `merge-gate` (source: GitHub Actions).
    (A check appears in the list after it ran one time. Add `merge-gate`
    only after the setup PR that creates it is merged.)
- Do not allow bypassing the above settings (applies to admins): on.
- Allow force pushes: off. Allow deletions: off.

## D2. Protection for the ledger branch (rule L1, decided in build step 4)

The ledger job creates the branch `harness-ledger` after the first PR CI run.
Then add a branch protection rule for `harness-ledger`:

- Allow force pushes: off. Allow deletions: off.
- Do not require a pull request or status checks on this branch.

## E. Secrets (rule S4)

- Keep zero repository-level Actions secrets. The script checks this.

## F. Untrusted input gate (rule S6)

- No action now. The task loader is part of the local runner. The agent
  loads no issue before the loader exists.

## G. Automatic merge settings (rules M1, M7)

- Settings > General > Pull Requests: "Allow auto-merge": on.
- Settings > Actions > General: "Allow GitHub Actions to create and approve
  pull requests": off.
- Settings > Secrets and variables > Actions > Variables: `AUTO_MERGE`
  (`on` or `off`) and `RULE_CHANGES` (`on` or `off`). These are the kill
  switches. The agent cannot change them.
- To stop one PR, apply the `hold` label.
