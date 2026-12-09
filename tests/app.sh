#!/bin/bash
# usage: tests/app.sh "<hash>" [screenshot.png]
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
P=$(cygpath -m /d/_mk/blockhex/build/app_test.html)
COMMON=(--headless=new --enable-unsafe-swiftshader --use-angle=swiftshader --allow-file-access-from-files --window-size=1500,900 --virtual-time-budget=${BUDGET:-60000} --user-data-dir="$(cygpath -m /tmp/bh_edge_profile)")
if [ -n "$2" ]; then
  "$EDGE" "${COMMON[@]}" --screenshot="$(cygpath -m "$(realpath -m "$2")")" "file:///$P#$1" >/dev/null 2>&1
  ls -la "$2"
else
  "$EDGE" "${COMMON[@]}" --dump-dom "file:///$P#$1" 2>/dev/null \
    | sed -n '/<pre id="out"/,/<\/pre>/p' \
    | sed -e 's/.*<pre id="out"[^>]*>//' -e 's/<\/pre>.*//' -e 's/&gt;/>/g' -e 's/&lt;/</g' -e 's/&amp;/\&/g'
fi
