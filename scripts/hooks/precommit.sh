#!/usr/bin/env sh
# Pre-commit gate (ADR-0030): lint ONLY the workspace(s) with staged changes.
# Fast and blocking. Docs-only commits touch neither workspace and pass instantly.
set -u

ROOT=$(git rev-parse --show-toplevel)
staged=$(git diff --cached --name-only)
status=0

# Shortcut-detector: unconditional — lowered-bar patterns can land in any file.
# Wide context lets it follow an `it.each` table into its test body (#1122); the other
# checks read only +/- lines, so extra context changes nothing for them.
git diff --cached --unified=20 | node "$ROOT/scripts/shortcut-detector.mjs" || status=1

# npm is the only package manager and script runner (ADR-0087).
if printf '%s\n' "$staged" | grep -q '^apps/api/'; then
  (cd apps/api && npm run lint) || status=1
fi
if printf '%s\n' "$staged" | grep -q '^apps/web/'; then
  (cd apps/web && npm run lint) || status=1
  # Design-token guard (#977, #1075): blocks dead muted classes and raw palette
  # colors before they spread by copy-paste from neighbouring files.
  node "$ROOT/scripts/check-design-tokens.mjs" || status=1
fi

exit $status
