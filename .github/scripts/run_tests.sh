#!/usr/bin/env bash
# Run the existing tests for one app. Usage: run_tests.sh <app>
set -uo pipefail
app="$1"
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"
export PUPPETEER_CORE="$root/.ci-tools/node_modules/puppeteer-core"
export PUPPETEER_PATH="$PUPPETEER_CORE"
export NODE_OPTIONS="--require $root/.github/scripts/puppeteer-compat.cjs${NODE_OPTIONS:+ $NODE_OPTIONS}"
shots="$RUNNER_TEMP/shots/$app/"
mkdir -p "$shots"
export SHOTS="$shots"
status=0

serve() { # serve <dir> -> sets PORT and SERVER_PID
  PORT=$((20000 + RANDOM % 20000))
  (cd "$1" && python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 & echo $! > "$RUNNER_TEMP/srv.pid")
  SERVER_PID=$(cat "$RUNNER_TEMP/srv.pid")
  for _ in $(seq 50); do curl -sf "http://127.0.0.1:$PORT/" >/dev/null && return 0; sleep 0.2; done
  echo "server for $1 did not start"; return 1
}

run() { echo "::group::$*"; "$@" || status=1; echo "::endgroup::"; }

case "$app" in
  number-train|beat-buddies|hop-hop|shape-post-box)
    serve "$app" || exit 1
    export BASE="http://127.0.0.1:$PORT/"
    for t in "$app"/test/e2e*.mjs; do run node "$t"; done
    kill "$SERVER_PID" 2>/dev/null || true
    ;;
  sleepy-kitten)
    for t in sleepy-kitten/test/*.test.mjs; do run node "$t"; done
    ;;
  chess-coach)
    run node --test chess-coach/test/chess.test.mjs
    ;;
  aud-idr-converter)
    run node aud-idr-converter/test/unit.test.js
    run node aud-idr-converter/test/e2e.test.js
    ;;
  zara-tricks)
    run node --test zara-tricks/test/unit.test.mjs
    serve zara-tricks || exit 1
    export BASE="http://127.0.0.1:$PORT/"
    run node zara-tricks/test/e2e.mjs
    kill "$SERVER_PID" 2>/dev/null || true
    ;;
  smart-home)
    run bash -c 'cd smart-home && node --test test/protocol.test.mjs'
    ;;
  *)
    # no test suite: syntax-check the app's JavaScript
    while IFS= read -r f; do run node --check "$f"; done < <(find "$app" -maxdepth 2 \( -name '*.js' -o -name '*.mjs' \) -not -path '*/node_modules/*')
    ;;
esac
exit $status
