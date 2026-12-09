#!/bin/bash
# usage: tests/run.sh <page.html> ; prints the #out block of the page after it ran in headless Edge
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
P=$(cygpath -m "$(realpath "$1")")
"$EDGE" --headless=new --disable-gpu --allow-file-access-from-files --virtual-time-budget=${BUDGET:-120000} --user-data-dir="$(cygpath -m /tmp/bh_edge_profile)" --dump-dom "file:///$P" 2>/dev/null | sed -n '/<pre id="out">/,/<\/pre>/p' | sed -e 's/<pre id="out">//' -e 's/<\/pre>.*//' -e 's/&lt;/</g' -e 's/&gt;/>/g' -e 's/&amp;/\&/g'
