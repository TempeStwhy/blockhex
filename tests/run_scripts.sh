#!/bin/bash
# runs scripts/*.js in the packed app (headless Edge), replays the recorded script, saves the exported BDF into out/
# usage: tests/run_scripts.sh [name-prefix]
cd /d/_mk/blockhex
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
P=$(cygpath -m /d/_mk/blockhex/build/app_test.html)
mkdir -p out
for f in scripts/${1:-}*.js; do
  n=$(basename "$f")
  enc=$(printf '%s' "$n" | od -An -tx1 | tr -d ' \n' | sed 's/\(..\)/%\1/g')
  "$EDGE" --headless=new --enable-unsafe-swiftshader --use-angle=swiftshader --allow-file-access-from-files --window-size=1500,900 --virtual-time-budget=120000 \
    --user-data-dir="$(cygpath -m /tmp/bh_edge_profile)" --dump-dom "file:///$P#auto=script&replay=1&bdf=1&neg=1&name=$enc" 2>/dev/null > /tmp/bh_dom.html
  echo "=== $n"
  sed -n '/<pre id="out"/,/<\/pre>/p' /tmp/bh_dom.html | sed -e 's/.*<pre id="out"[^>]*>//' -e 's/<\/pre>.*//' -e 's/&gt;/>/g' -e 's/&lt;/</g' -e 's/&amp;/\&/g' | sed -n '/^SCRIPT /,$p' | grep -v '^END$'
  sed -n '/<pre id="bdf"/,/<\/pre>/p' /tmp/bh_dom.html | sed -e 's/.*<pre id="bdf"[^>]*>//' -e 's/<\/pre>.*//' > /tmp/bh_bdf.txt
  if [ -s /tmp/bh_bdf.txt ]; then
    name=$(head -1 /tmp/bh_bdf.txt)
    tail -n +2 /tmp/bh_bdf.txt > "out/$name"
    echo "saved out/$name: $(grep -c '^GRID\*' "out/$name") GRID*, $(grep -c '^CHEXA' "out/$name") CHEXA, $(wc -c < "out/$name") bytes"
  fi
done
