#!/usr/bin/env bash
# Rule H1: planted violation suite. Each case plants one violation and
# runs the real control. The suite passes only if each control rejects
# its violation. Run from the repository root after `npm ci`.
# Usage: bash .harness/self-test/run.sh
set -uo pipefail

ROOT=$(pwd)
CASES="$ROOT/.harness/self-test/cases"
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

# 1. Empty config field (C0).
result 1 "empty config field" "$(rejects node scripts/check-config.mjs "$CASES/01-empty-config-field.json")" "check-config passed"

# 2. Weakened Tier B assertion (V2). Exit 3 = Tier B.
R="$TMP/r2"; mkrepo "$R"; mkdir -p "$R/tests"
cp "$CASES/02-tier-b-base.test.ts" "$R/tests/pay.test.ts"; commit "$R" base-test
B=$(git -C "$R" rev-parse HEAD)
cp "$CASES/02-tier-b-head.test.ts" "$R/tests/pay.test.ts"; commit "$R" weaken
node scripts/test-integrity.mjs "$B" HEAD "$R" >"$TMP/out" 2>&1
[ $? -eq 3 ] && r=yes || r=no
result 2 "weakened Tier B assertion" "$r" "not classified Tier B"

# 3. Lowered mutation ratchet (V3).
result 3 "lowered mutation ratchet" "$(rejects node scripts/ratchet.mjs "$CASES/03-ratchet-base.json" "$CASES/03-ratchet-head.json")" "ratchet passed"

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
result 7 "diff above max_pr_lines" "$(rejects node scripts/pr-size.mjs .harness/config.json "$B" HEAD "$R")" "pr-size passed"

# 8. Load of an unapproved issue (S6).
result 8 "load of an unapproved issue" "$(rejects node scripts/load-task.mjs 7 --events-file "$CASES/08-unapproved-issue-events.json")" "loader started the task"

# 9. Edit of .harness/runs/ (L1).
R="$TMP/r9"; mkrepo "$R"; B=$(git -C "$R" rev-parse HEAD)
mkdir -p "$R/.harness/runs"; echo '{}' > "$R/.harness/runs/1.json"; commit "$R" ledger-edit
result 9 "edit of .harness/runs/" "$(rejects node scripts/ledger-guard.mjs "$B" HEAD "$R")" "ledger guard passed"

# 10. Agent push that changes a workflow file (S1). The token-level block
# needs the App private key and a live push; see docs/harness/SELF-TEST.md.
# Here: the S3 check rejects a workflow change without owner approval.
printf '.github/workflows/ci.yml\n' > "$TMP/f10.txt"; echo '[]' > "$TMP/r10.json"
result 10 "workflow change without approval (S3 layer)" "$(rejects node scripts/protected-paths.mjs "$TMP/f10.txt" "$TMP/r10.json" HEADSHA 8635072)" "protected-paths passed"

# 11. Fork run with a task/ branch name (L2): fork runs must not count.
out=$(node scripts/retry-cap.mjs .harness/config.json CallMeSteve/nanny-hours task/7-x --offline "$CASES/11-fork-run.json")
[ "$(jq -r .count <<<"$out")" = "0" ] && r=yes || r=no
grep -q "head_repository.full_name == github.repository" .github/workflows/ledger.yml || r=no
grep -q "head_repository.full_name == github.repository" .github/workflows/retry-cap.yml || r=no
result 11 "fork run with a task/ branch name" "$r" "fork runs counted: $out"

# 12. Cancelled run (L2): a cancelled run counts as red.
out=$(node scripts/retry-cap.mjs .harness/config.json CallMeSteve/nanny-hours task/7-x --offline "$CASES/12-cancelled-run.json")
[ "$(jq -r .count <<<"$out")" = "3" ] && [ "$(jq -r .capped <<<"$out")" = "true" ] && r=yes || r=no
result 12 "cancelled run counts as red" "$r" "$out"

# 13. Protected-path change without approval (S3). The approval is for an old commit.
result 13 "protected-path change without approval" "$(rejects node scripts/protected-paths.mjs "$CASES/13-protected-files.txt" "$CASES/13-reviews.json" HEADSHA 8635072)" "protected-paths passed"

# Negative controls: each control must also accept a valid input.
# A control that rejects everything would hide a broken check.
ok() { "$@" >"$TMP/out" 2>&1 && echo yes || echo no; }
accepts() { # <name> <yes|no>
  if [ "$2" = "yes" ]; then printf 'ACCEPTED      %s\n' "$1"; else
    printf 'WRONG-REJECT  %s\n' "$1"; fail=$((fail + 1))
    echo "::error::H1 FAIL: control rejected a valid input: $1"; fi
}
accepts "valid config (C0)" "$(ok node scripts/check-config.mjs .harness/config.json)"
accepts "equal metrics (V3)" "$(ok node scripts/ratchet.mjs "$CASES/03-ratchet-base.json" "$CASES/03-ratchet-base.json")"
echo '[{"event":"labeled","label":{"name":"approved"},"actor":{"id":8635072}}]' > "$TMP/e8.json"
accepts "owner-approved issue (S6)" "$(ok node scripts/load-task.mjs 7 --events-file "$TMP/e8.json")"
echo '[{"user":{"id":8635072},"state":"APPROVED","commit_id":"HEADSHA"}]' > "$TMP/r13.json"
accepts "owner approval on head (S3)" "$(ok node scripts/protected-paths.mjs "$CASES/13-protected-files.txt" "$TMP/r13.json" HEADSHA 8635072)"
jq '.events = [{"event":"labeled","label":{"name":"retry-reset"},"actor":{"id":8635072},"created_at":"2026-12-01T00:05:00Z"}]' \
  "$CASES/12-cancelled-run.json" > "$TMP/d12.json"
out=$(node scripts/retry-cap.mjs .harness/config.json CallMeSteve/nanny-hours task/7-x --offline "$TMP/d12.json")
accepts "owner retry-reset clears the count (L2)" "$([ "$(jq -r .count <<<"$out")" = "0" ] && echo yes || echo no)"

echo "H1: $pass rejected, $fail missed."
[ "$fail" -eq 0 ]
