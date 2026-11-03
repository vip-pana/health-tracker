#!/bin/bash
# Regenerate the PNG app icons from the SVGs in public/ (needs rsvg-convert: brew install librsvg).
#   icon.svg       rounded square: favicon and the manifest's "any" icons
#   icon-full.svg  full bleed: iOS Home screen (iOS rounds it itself) and Android "maskable"
set -euo pipefail
cd "$(dirname "$0")/../public"
rsvg-convert -w 192 -h 192 icon.svg -o icon-192.png
rsvg-convert -w 512 -h 512 icon.svg -o icon-512.png
rsvg-convert -w 512 -h 512 icon-full.svg -o icon-maskable-512.png
rsvg-convert -w 180 -h 180 icon-full.svg -o apple-touch-icon.png
# Native iOS app icon (1024, full bleed, no transparency: iOS rounds it and rejects alpha).
rsvg-convert -w 1024 -h 1024 -b "#000000" icon-full.svg -o ../ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png
# Launch screen: the icon centred on black (scaled to fill the screen, so ~120 pt on a phone).
splash=../ios/App/App/Assets.xcassets/Splash.imageset
rsvg-convert -w 400 -h 400 icon.svg -o "$splash/splash-2732x2732.png"
sips -p 2732 2732 --padColor 000000 "$splash/splash-2732x2732.png" >/dev/null
cp "$splash/splash-2732x2732.png" "$splash/splash-2732x2732-1.png"
cp "$splash/splash-2732x2732.png" "$splash/splash-2732x2732-2.png"
