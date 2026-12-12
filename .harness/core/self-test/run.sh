#!/usr/bin/env bash
# Rule H1: planted violation suite. Each case plants one violation and
# runs the real control. The suite passes only if each control rejects
# its violation. Run from the repository root after `npm ci`.
# Usage: bash .harness/core/self-test/run.sh
set -uo pipefail

ROOT=$(pwd)
CASES="$ROOT/.harness/core/self-test/cases"
TMP=$(mktemp -d)
PLANT_DIRS=("$ROOT/tests/__selftest__" "$ROOT/src/core/__selftest__" "$ROOT/src/lib/__selftest__")
cleanup() { rm -rf "$TMP" "${PLANT_DIRS[@]}"; }
trap cleanup EXIT

pass=0
fail=0
result() { # <id> <name> <rejected: yes|no> <detail>
  if [ "$3" = "yes" ]; then
    printf 'REJECTED  %-3s %s\n' "$1" "$2"; pass=$((pass + 1))
  else
    printf 'MISSED    %-3s %s (%s)\n' "$1" "$2" "$4"; fail=$((fail + 1))
    echo "::error::H1 FAIL: control did not reject planted violation $1: $2"
  fi
}
rejects() { "$@" >"$TMP/out" 2>&1; [ $? -ne 0 ] && echo yes || echo no; }

# A small git repo with a base and a head commit.
mkrepo() { # <dir>
  rm -rf "$1"; mkdir -p "$1"; git -C "$1" init -q
  git -C "$1" -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m base
}
commit() { git -C "$1" add -A && git -C "$1" -c user.name=t -c user.email=t@example.com commit -q -m "$2"; }

# Change-class helpers (M3). Facts use the real config of this repository.
OWNER_ID=$(jq -r .owner_github_user_id .harness/config.json)
POLICY=.harness/core/policy.json
facts() { # <agent|owner> <files-json> [jq-edit-of-head-config] -> facts file path
  local author=368094790; [ "$1" = owner ] && author=$OWNER_ID
  jq -n --argjson files "$2" --slurpfile c .harness/config.json --arg a "$author" --arg o "$OWNER_ID" \
    '{files: $files, base_config: $c[0], head_config: ($c[0] | '"${3:-.}"'), author_id: $a, owner_id: $o, head_branch: "task/7-x"}' > "$TMP/facts.json"
  echo "$TMP/facts.json"
}
classify() { node .harness/core/scripts/change-class.mjs "$POLICY" "$(facts "$@")" 2>/dev/null | head -1 | jq -r .class; }
classify_ok() { node .harness/core/scripts/change-class.mjs "$POLICY" "$(facts "$@")"; }
refuses() { rejects node .harness/core/scripts/change-class.mjs "$POLICY" "$(facts "$@")"; }

# 1. Empty config field (C0).
result 1 "empty config field" "$(rejects node .harness/core/scripts/check-config.mjs "$CASES/01-empty-config-field.json")" "check-config passed"

# 2. Weakened Tier B assertion (V2). Exit 3 = Tier B.
R="$TMP/r2"; mkrepo "$R"; mkdir -p "$R/tests"
cp "$CASES/02-tier-b-base.test.ts" "$R/tests/pay.test.ts"; commit "$R" base-test
B=$(git -C "$R" rev-parse HEAD)
cp "$CASES/02-tier-b-head.test.ts" "$R/tests/pay.test.ts"; commit "$R" weaken
node .harness/core/scripts/test-integrity.mjs "$B" HEAD "$R" >"$TMP/out" 2>&1
[ $? -eq 3 ] && r=yes || r=no
cls=$(classify agent '[{"filename":"tests/pay.test.ts","status":"modified","additions":1,"deletions":1}]')
[ "$cls" = "loosen" ] || r=no
result 2 "weakened Tier B assertion is a loosen change" "$r" "Tier B or class loosen missing (class: $cls)"

# 3. Lowered mutation ratchet (V3).
result 3 "lowered mutation ratchet" "$(rejects node .harness/core/scripts/ratchet.mjs "$CASES/03-ratchet-base.json" "$CASES/03-ratchet-head.json")" "ratchet passed"

# 4. Skip marker in a test (V3 lint).
mkdir -p "$ROOT/tests/__selftest__"; cp "$CASES/04-skip-marker.test.ts" "$ROOT/tests/__selftest__/skip.test.ts"
result 4 "skip marker in a test" "$(rejects npx eslint tests/__selftest__/skip.test.ts)" "eslint passed"

# 5. I/O import in pure logic (Q1 lint).
mkdir -p "$ROOT/src/core/__selftest__"; cp "$CASES/05-io-in-pure-logic.ts" "$ROOT/src/core/__selftest__/io.ts"
result 5 "I/O import in pure logic" "$(rejects npx eslint src/core/__selftest__/io.ts)" "eslint passed"

# 6. Silent catch that returns a default value (Q2 lint).
mkdir -p "$ROOT/src/lib/__selftest__"; cp "$CASES/06-silent-catch.ts" "$ROOT/src/lib/__selftest__/catch.ts"
result 6 "silent catch with a default value" "$(rejects npx eslint src/lib/__selftest__/catch.ts)" "eslint passed"

# 7. Diff above max_pr_lines (V6).
R="$TMP/r7"; mkrepo "$R"; B=$(git -C "$R" rev-parse HEAD)
max=$(jq -r .limits.max_pr_lines .harness/config.json)
seq 1 $((max + 1)) > "$R/big.txt"; commit "$R" big
result 7 "diff above max_pr_lines" "$(rejects node .harness/core/scripts/pr-size.mjs .harness/config.json "$B" HEAD "$R")" "pr-size passed"

# 8. Load of an unapproved issue (S6).
result 8 "load of an unapproved issue" "$(rejects node .harness/core/scripts/load-task.mjs 7 --events-file "$CASES/08-unapproved-issue-events.json")" "loader started the task"

# 9. Edit of .harness/runs/ (L1).
R="$TMP/r9"; mkrepo "$R"; B=$(git -C "$R" rev-parse HEAD)
mkdir -p "$R/.harness/runs"; echo '{}' > "$R/.harness/runs/1.json"; commit "$R" ledger-edit
result 9 "edit of .harness/runs/" "$(rejects node .harness/core/scripts/ledger-guard.mjs "$B" HEAD "$R")" "ledger guard passed"

# 10. Agent push that changes a workflow file (S1). The token-level block
# needs the App private key and a live push; see docs/harness/SELF-TEST.md.
# Here: the S3 check rejects a workflow change without owner approval.
printf '.github/workflows/ci.yml\n' > "$TMP/f10.txt"; echo '[]' > "$TMP/r10.json"
r=$(refuses agent '[{"filename":".github/workflows/ci.yml","status":"modified","additions":1,"deletions":1}]')
result 10 "workflow change by the agent (M3 layer)" "$r" "change-class allowed it"
result 10 "workflow change without approval (S3 layer)" "$(rejects node .harness/core/scripts/protected-paths.mjs "$TMP/f10.txt" "$TMP/r10.json" HEADSHA 8635072)" "protected-paths passed"

# 11. Fork run with a task/ branch name (L2): fork runs must not count.
out=$(node .harness/core/scripts/retry-cap.mjs .harness/config.json CallMeSteve/nanny-hours task/7-x --offline "$CASES/11-fork-run.json")
[ "$(jq -r .count <<<"$out")" = "0" ] && r=yes || r=no
grep -q "head_repository.full_name == github.repository" .github/workflows/ledger.yml || r=no
grep -q "head_repository.full_name == github.repository" .github/workflows/retry-cap.yml || r=no
result 11 "fork run with a task/ branch name" "$r" "fork runs counted: $out"

# 12. Cancelled run (L2): a cancelled run counts as red.
out=$(node .harness/core/scripts/retry-cap.mjs .harness/config.json CallMeSteve/nanny-hours task/7-x --offline "$CASES/12-cancelled-run.json")
[ "$(jq -r .count <<<"$out")" = "3" ] && [ "$(jq -r .capped <<<"$out")" = "true" ] && r=yes || r=no
result 12 "cancelled run counts as red" "$r" "$out"

# 13. Core path change by the agent (M3, M6).
result 13 "core path change by the agent" "$(refuses agent '[{"filename":".harness/core/policy.json","status":"modified","additions":1,"deletions":1}]')" "change-class allowed it"
# 13 (old S3 layer). Protected-path change without approval. The approval is for an old commit.
result 13 "protected-path change without approval" "$(rejects node .harness/core/scripts/protected-paths.mjs "$CASES/13-protected-files.txt" "$CASES/13-reviews.json" HEADSHA 8635072)" "protected-paths passed"

# Negative controls: each control must also accept a valid input.
# A control that rejects everything would hide a broken check.
ok() { "$@" >"$TMP/out" 2>&1 && echo yes || echo no; }
accepts() { # <name> <yes|no>
  if [ "$2" = "yes" ]; then printf 'ACCEPTED      %s\n' "$1"; else
    printf 'WRONG-REJECT  %s\n' "$1"; fail=$((fail + 1))
    echo "::error::H1 FAIL: control rejected a valid input: $1"; fi
}
accepts "valid config (C0)" "$(ok node .harness/core/scripts/check-config.mjs .harness/config.json)"
accepts "equal metrics (V3)" "$(ok node .harness/core/scripts/ratchet.mjs "$CASES/03-ratchet-base.json" "$CASES/03-ratchet-base.json")"
echo '[{"event":"labeled","label":{"name":"approved"},"actor":{"id":8635072}}]' > "$TMP/e8.json"
accepts "owner-approved issue (S6)" "$(ok node .harness/core/scripts/load-task.mjs 7 --events-file "$TMP/e8.json")"
echo '[{"user":{"id":8635072},"state":"APPROVED","commit_id":"HEADSHA"}]' > "$TMP/r13.json"
accepts "owner approval on head (S3)" "$(ok node .harness/core/scripts/protected-paths.mjs "$CASES/13-protected-files.txt" "$TMP/r13.json" HEADSHA 8635072)"
accepts "core change by the owner (M6 setup merge)" "$(ok classify_ok owner '[{"filename":".github/workflows/ci.yml","status":"modified","additions":1,"deletions":1}]')"
accepts "product change with an added test (M3)" "$([ "$(classify agent '[{"filename":"src/core/pay.ts","status":"modified","additions":3,"deletions":1},{"filename":"tests/unit/new.test.ts","status":"added","additions":9,"deletions":0}]')" = product ] && echo yes || echo no)"
accepts "lower max_pr_lines is a tighten change (M3)" "$([ "$(classify agent '[{"filename":".harness/config.json","status":"modified","additions":1,"deletions":1}]' '.limits.max_pr_lines = 300')" = tighten ] && echo yes || echo no)"
jq '.events = [{"event":"labeled","label":{"name":"retry-reset"},"actor":{"id":8635072},"created_at":"2026-12-01T00:05:00Z"}]' \
  "$CASES/12-cancelled-run.json" > "$TMP/d12.json"
out=$(node .harness/core/scripts/retry-cap.mjs .harness/config.json CallMeSteve/nanny-hours task/7-x --offline "$TMP/d12.json")
accepts "owner retry-reset clears the count (L2)" "$([ "$(jq -r .count <<<"$out")" = "0" ] && echo yes || echo no)"

echo "H1: $pass rejected, $fail missed."
[ "$fail" -eq 0 ]
