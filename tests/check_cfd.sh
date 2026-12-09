#!/bin/bash
# Reads the exported Fluent .msh and CGNS files with independent tools: cgnscheck / cgnslist (CGNS library) and
# OpenFOAM fluent3DMeshToFoam + checkMesh. Needs in WSL: apt install cgns-convert openfoam
# usage: tests/check_cfd.sh [script-name-prefix ...]
#   without arguments: the small models of tests/test_edit.html (box with groups, prism, pyramid)
#   with prefixes:     also the meshes of scripts/<prefix>*.js, e.g. tests/check_cfd.sh 01 04
D=$(cd "$(dirname "$0")/.." && pwd)
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
T=$D/build/cfd_check; rm -rf "$T"; mkdir -p "$T"
COMMON=(--headless=new --enable-unsafe-swiftshader --use-angle=swiftshader --allow-file-access-from-files --window-size=1500,900 --user-data-dir="$(cygpath -m /tmp/bh_edge_profile_cfd)")
"$EDGE" "${COMMON[@]}" --virtual-time-budget=120000 --dump-dom "file:///$(cygpath -m "$D/tests/test_edit.html")#dump" 2>/dev/null > "$T/edit.html"
pages=("$T/edit.html")
for pre in "$@"; do
  for f in "$D"/scripts/${pre}*.js; do
    n=$(basename "$f"); enc=$(printf '%s' "$n" | od -An -tx1 | tr -d ' \n' | sed 's/\(..\)/%\1/g')
    "$EDGE" "${COMMON[@]}" --virtual-time-budget=180000 --dump-dom "file:///$(cygpath -m "$D/build/app_test.html")#auto=script&cfd=1&name=$enc" 2>/dev/null > "$T/s_${pre}.html"
    pages+=("$T/s_${pre}.html")
  done
done
wsl_path() { echo "/mnt/$(cygpath -m "$1" | sed -e 's#^\([A-Za-z]\):#\L\1#')"; }
args=(); for p in "${pages[@]}"; do args+=("$(wsl_path "$p")"); done
MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu-22.04 -u root -e python3 "$(wsl_path "$D/tests/check_cfd.py")" "${args[@]}" 2>&1 | tr -d '\0' | grep -v 'localhost'
