#!/bin/zsh -l
# Monthly capture run, started by launchd (launchd/com.thai-ui-library.monthly-run.plist).
# A login shell, so PATH finds node, npm and docker the way Terminal does.
# Resumes last month's run first if it never finished.
set -euo pipefail
cd "${0:A:h}/.."

if command -v colima >/dev/null && ! colima status >/dev/null 2>&1; then
  colima start
fi
npm run db:up
node scripts/run.mjs
