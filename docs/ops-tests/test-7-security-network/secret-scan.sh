#!/usr/bin/env bash
# Defensive search for credential-shaped strings in tracked/working files.
# It prints file and kind only. It never prints the matched value.
set -uo pipefail
cd "$(dirname "$0")/../../.."
found=0
scan() {
  local label="$1" pattern="$2"
  local hits
  hits=$(grep -rIlE --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=docs "$pattern" . 2>/dev/null || true)
  for f in $hits; do
    echo "FINDING: ${label} in ${f}"
    found=1
  done
}
scan "postgres connection string with password" 'postgres(ql)?://[^:[:space:]]+:[^@[:space:]]+@'
scan "neon owner credential" 'neondb_owner:'
scan "private key block" 'BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY'
scan "aws access key id" 'AKIA[0-9A-Z]{16}'
scan "github token" 'gh[pousr]_[A-Za-z0-9]{20,}'
scan "google api key" 'AIza[0-9A-Za-z_-]{30,}'
scan "telegram bot token assignment" 'TELEGRAM_BOT_TOKEN=[0-9]{6,}:'
scan "hardcoded jwt secret assignment (non-placeholder)" 'JWT_SECRET=[A-Za-z0-9_-]{32,}'
if [ "$found" -eq 0 ]; then echo "no credential-shaped strings found in scanned paths"; fi
exit 0
