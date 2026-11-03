#!/bin/bash
# Register the iOS app's Google URL scheme (the reversed iOS client id) in Info.plist: Google's sign-in
# returns to the app through it. Run once with the iOS client id from Google Cloud, then rebuild in Xcode.
#   bash scripts/ios-google.sh 1234-abcd.apps.googleusercontent.com
set -euo pipefail
cd "$(dirname "$0")/.."
ID="${1:?iOS client id, e.g. 1234-abcd.apps.googleusercontent.com}"
SCHEME="com.googleusercontent.apps.${ID%.apps.googleusercontent.com}"
PLIST=ios/App/App/Info.plist
pb() { /usr/libexec/PlistBuddy -c "$1" "$PLIST"; }
pb "Delete :CFBundleURLTypes" 2> /dev/null || true
pb "Add :CFBundleURLTypes array"
pb "Add :CFBundleURLTypes:0 dict"
pb "Add :CFBundleURLTypes:0:CFBundleURLName string google"
pb "Add :CFBundleURLTypes:0:CFBundleURLSchemes array"
pb "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string $SCHEME"
echo "Info.plist: URL scheme $SCHEME"
