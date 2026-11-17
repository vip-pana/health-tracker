#!/bin/bash
# Builds the normal iOS app (pages from production) and installs it on the iPhone, no Xcode window.
# With a free Apple account the signing profile lasts 7 days and Xcode reuses it until it expires, so
# reinstalling alone renews nothing: the cached profile is deleted first and Xcode makes a fresh one.
#   bun run app:install           # the first iPhone that devicectl sees (cable, or wifi once
#                                 # "Connect via network" is on in Xcode → Devices and Simulators)
#   bun run app:install <udid>    # a specific one (xcrun devicectl list devices)
# `bun run app:autorenew` runs this by itself every few days (scripts/app-autorenew.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
BUNDLE_ID=it.panacciulli.nunmollapp
DEVICE="${1:-}"
if [ -z "$DEVICE" ]; then
  LIST="$(mktemp)"
  xcrun devicectl list devices --json-output "$LIST" > /dev/null
  DEVICE="$(python3 -c '
import json, sys
devices = json.load(open(sys.argv[1]))["result"]["devices"]
phones = [d for d in devices if d["hardwareProperties"].get("platform") == "iOS"]
print(phones[0]["identifier"] if phones else "")' "$LIST")"
  rm -f "$LIST"
fi
[ -n "$DEVICE" ] || { echo "Nessun iPhone trovato: collegalo e sbloccalo (xcrun devicectl list devices)" >&2; exit 1; }

echo "==> Build web e cap sync"
bunx vite build --mode native > /dev/null
bunx cap sync ios

echo "==> Profilo di firma nuovo"
PROFILES="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
STASH="$(mktemp -d)"
for f in "$PROFILES"/*.mobileprovision; do
  [ -e "$f" ] || continue
  if security cms -D -i "$f" 2> /dev/null | plutil -extract Entitlements.application-identifier raw - 2> /dev/null | grep -q "\.$BUNDLE_ID$"; then
    mv "$f" "$STASH/"
  fi
done
# Apple can time out: put the old profile back so a failed run never leaves the Mac without one
restore() { mv "$STASH"/*.mobileprovision "$PROFILES/" 2> /dev/null || true; }

echo "==> Build iOS"
BUILD="$HOME/Library/Developer/Xcode/DerivedData/NunMollapp-cli"
LOG="${TMPDIR:-/tmp}/nunmollapp-xcodebuild.log"
xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath "$BUILD" -allowProvisioningUpdates build > "$LOG" 2>&1 ||
  { restore; grep -E 'error:' "$LOG" | tail -20 >&2; echo "Build fallita, log completo: $LOG" >&2; exit 1; }
rm -rf "$STASH"
APP="$BUILD/Build/Products/Release-iphoneos/App.app"
EXPIRES="$(security cms -D -i "$APP/embedded.mobileprovision" | plutil -extract ExpirationDate raw -)"

echo "==> Installo su $DEVICE"
xcrun devicectl device install app --device "$DEVICE" "$APP" > /dev/null ||
  { echo "iPhone non raggiungibile: sbloccalo, collegalo con il cavo (o stessa wifi) e rilancia." >&2; exit 1; }
xcrun devicectl device process launch --device "$DEVICE" "$BUNDLE_ID" > /dev/null 2>&1 || true
echo "==> Fatto: l'app si apre fino al $EXPIRES (UTC)."
