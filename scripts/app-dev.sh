#!/bin/bash
# The iOS app with live reload: its pages come from Vite on this Mac (http, port 5173) and the API from
# the local server through Vite's proxy. Install it once from Xcode (this script opens it); afterwards
# every save shows up on the phone. `bun run app:build` + Run in Xcode puts the normal app back.
#   bun run app:dev            # the Mac's Tailscale IP (phone on the tailnet), else its wifi IP
#   bun run app:dev 192.168.1.14
set -euo pipefail
cd "$(dirname "$0")/.."
HOST="${1:-}"
[ -n "$HOST" ] || HOST="$(tailscale ip -4 2> /dev/null | head -1 || true)"
[ -n "$HOST" ] || HOST="$(ipconfig getifaddr en0 || true)"
[ -n "$HOST" ] || { echo "Non trovo l'indirizzo del Mac: passalo, es. bun run app:dev 192.168.1.14" >&2; exit 1; }
export CAP_DEV_URL="http://$HOST:5173"
echo "==> App in sviluppo: pagine da $CAP_DEV_URL"
bunx vite build --mode native > /dev/null
bunx cap sync ios
bunx cap open ios
if curl -s -o /dev/null --max-time 2 http://localhost:5173/; then
  echo "==> In Xcode: scegli il telefono e premi Run (solo la prima volta). Uso il bun run dev già acceso."
else
  echo "==> In Xcode: scegli il telefono e premi Run (solo la prima volta). Server e Vite partono qui:"
  bun run dev
fi
