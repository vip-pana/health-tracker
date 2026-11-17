#!/bin/bash
# Keeps the iOS app signed with a free Apple account (7-day profiles) without the cable.
#   bun run app:autorenew          # installs a LaunchAgent on this Mac (once)
#   bun run app:autorenew off      # removes it
#   bash scripts/app-autorenew.sh run   # what the agent runs
# The agent wakes every 3 hours; `run` reinstalls only when the last success is 3+ days old, so there
# are 4 days to find the iPhone on the same wifi ("Connect via network" in Xcode → Devices and
# Simulators). Log: ~/Library/Logs/nunmollapp-renew.log.
set -euo pipefail
cd "$(dirname "$0")/.."
LABEL=it.panacciulli.nunmollapp.renew
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/nunmollapp-renew.log"
STAMP="$HOME/Library/Application Support/NunMollapp/last-install"
EVERY_DAYS=3

case "${1:-on}" in
  run)
    if [ -f "$STAMP" ] && [ $(($(date +%s) - $(cat "$STAMP"))) -lt $((EVERY_DAYS * 86400)) ]; then exit 0; fi
    echo "--- $(date '+%F %T')"
    if bash scripts/app-install.sh; then
      mkdir -p "$(dirname "$STAMP")"
      date +%s > "$STAMP"
    else
      osascript -e 'display notification "iPhone non raggiungibile, riprovo tra 3 ore" with title "NunMollapp: rinnovo non riuscito"' || true
    fi
    ;;
  on)
    mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG")"
    cat > "$PLIST" << EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$PWD/scripts/app-autorenew.sh</string><string>run</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>LANG</key><string>en_US.UTF-8</string><key>LC_ALL</key><string>en_US.UTF-8</string><key>PATH</key><string>$(dirname "$(command -v bun)"):/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin</string></dict>
  <key>StartInterval</key><integer>10800</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF
    launchctl bootout "gui/$(id -u)/$LABEL" 2> /dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    echo "Rinnovo automatico attivo (ogni $EVERY_DAYS giorni). Log: $LOG"
    ;;
  off)
    launchctl bootout "gui/$(id -u)/$LABEL" 2> /dev/null || true
    rm -f "$PLIST"
    echo "Rinnovo automatico spento."
    ;;
  *)
    echo "Uso: bun run app:autorenew [on|off]" >&2
    exit 1
    ;;
esac
