#!/usr/bin/env bash
# Build step 1 check (rules S1, S3, S4).
# Run it with the GitHub CLI signed in. Each FAIL line names one gap.
# Exit code 0 = all checks pass. Exit code 1 = one or more checks fail.
# Usage: .harness/core/scripts/verify-lockdown.sh [owner/repo] [agent-login]
set -uo pipefail

REPO="${1:-CallMeSteve/nanny-hours}"
AGENT="${2:-$(jq -r '.agent_github_login // ""' .harness/config.json 2>/dev/null)}"
fails=0
pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; fails=$((fails + 1)); }

repo=$(gh api "repos/$REPO") || { echo "FAIL: cannot read $REPO"; exit 1; }
want=$(jq -r .repo_visibility .harness/config.json)
[ "$(jq -r .visibility <<<"$repo")" = "$want" ] && pass "repository visibility is $want" || fail "repository visibility is not $want (config)"

if bp=$(gh api "repos/$REPO/branches/main/protection" 2>/dev/null); then
  pass "main has branch protection"
  [ "$(jq -r '.enforce_admins.enabled' <<<"$bp")" = "true" ] \
    && pass "protection applies to admins" || fail "protection does not apply to admins"
  [ "$(jq -r '.required_pull_request_reviews.require_code_owner_reviews // false' <<<"$bp")" = "true" ] \
    && pass "code-owner review is required" || fail "code-owner review is not required"
  [ "$(jq -r '.required_pull_request_reviews.dismiss_stale_reviews // false' <<<"$bp")" = "true" ] \
    && pass "a new push removes old approvals" || fail "a new push does not remove old approvals"
  [ "$(jq -r '.allow_force_pushes.enabled' <<<"$bp")" = "false" ] \
    && pass "force push is blocked" || fail "force push is allowed"
  [ "$(jq -r '.allow_deletions.enabled' <<<"$bp")" = "false" ] \
    && pass "branch delete is blocked" || fail "branch delete is allowed"
  jq -e '.required_status_checks.contexts | index("protected-paths")' <<<"$bp" >/dev/null \
    && pass "check protected-paths is required" || fail "check protected-paths is not required"
  for c in privacy-scan ci pr-size test-integrity ratchets regression-proof retry-cap self-test; do
    jq -e --arg c "$c" '.required_status_checks.contexts | index($c)' <<<"$bp" >/dev/null \
      && pass "check $c is required" || fail "check $c is not required"
  done
else
  fail "main has no branch protection (on GitHub Free, only a public repository has it)"
fi

gh api "repos/$REPO/contents/.github/CODEOWNERS?ref=main" >/dev/null 2>&1 \
  && pass "CODEOWNERS is on main" || fail "CODEOWNERS is not on main"

if n=$(gh api "repos/$REPO/actions/secrets" --jq .total_count 2>/dev/null); then
  [ "$n" = "0" ] && pass "no repository-level Actions secrets" || fail "$n repository-level Actions secrets exist (rule S4)"
else
  fail "cannot read the Actions secrets list (run as the owner)"
fi

if [ -z "$AGENT" ]; then
  fail "agent_github_login is empty in .harness/config.json (rule S1)"
elif [[ "$AGENT" == *"[bot]" ]]; then
  slug="${AGENT%\[bot\]}"
  if perms=$(gh api "apps/$slug" --jq '.permissions' 2>/dev/null); then
    want='{"contents":"write","metadata":"read","pull_requests":"write"}'
    [ "$(jq -cS . <<<"$perms")" = "$want" ] \
      && pass "App $slug has only contents:write, pull_requests:write, metadata:read" \
      || fail "App $slug permissions are $(jq -cS . <<<"$perms"); want $want (rule S1)"
  else
    fail "cannot read App $slug (run as the owner)"
  fi
  if ! all=$(gh api user/installations 2>/dev/null); then
    fail "cannot read the App installations (run as the owner)"
  elif ! inst=$(jq -er --arg s "$slug" '.installations[] | select(.app_slug == $s) | .id' <<<"$all"); then
    fail "App $slug is not installed (needs the private key first)"
  else
    repos=$(gh api "user/installations/$inst/repositories" --jq '[.repositories[].full_name] | join(",")')
    [ "$repos" = "$REPO" ] && pass "App $slug is installed on $REPO only" \
      || fail "App $slug is installed on: $repos (want $REPO only)"
  fi
elif perm=$(gh api "repos/$REPO/collaborators/$AGENT/permission" --jq .permission 2>/dev/null); then
  case "$perm" in
    write) pass "agent $AGENT has write, not admin" ;;
    *) fail "agent $AGENT has permission '$perm'; it must be 'write' (rule S1)" ;;
  esac
else
  fail "cannot read the permission of agent $AGENT (run as the owner)"
fi

echo "Result: $fails failed check(s)."
[ "$fails" -eq 0 ]
