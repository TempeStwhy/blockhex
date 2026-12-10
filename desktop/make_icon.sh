#!/bin/bash
# Renders the logo (the i-logo symbol of src/index.html) with headless Edge and packs desktop/app.ico.
# Only needed when the logo changes; app.ico is stored in the repository.
D=$(cd "$(dirname "$0")/.." && pwd)
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
PY=${PYTHON:-python3}
T=$D/build/icon; mkdir -p "$T"
cat > "$T/logo.html" <<'EOF'
<!DOCTYPE html><html><body style="margin:0;background:transparent;overflow:hidden">
<svg viewBox="0 0 128 128" style="display:block;position:absolute;left:0;top:0;width:100vh;height:100vh">
<defs><linearGradient id="lgF" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f4f4"/><stop offset=".45" stop-color="#bdbdbd"/><stop offset="1" stop-color="#808080"/></linearGradient><linearGradient id="lgX" gradientUnits="userSpaceOnUse" x1="52" y1="58" x2="10" y2="104"><stop offset="0" stop-color="#5e5e5e"/><stop offset="1" stop-color="#262626"/></linearGradient><linearGradient id="lgH" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2a2a"/><stop offset="1" stop-color="#4a4a4a"/></linearGradient><clipPath id="lgC"><rect width="128" height="128" rx="24"/></clipPath></defs><rect width="128" height="128" rx="24" fill="#1f1f1f"/><g clip-path="url(#lgC)"><path fill="url(#lgX)" d="M22 24 58 97h30L40 128H0V42z"/><path fill="#6f6f6f" d="M22 24 58 97l-8 4L14 30z"/><path fill="url(#lgH)" d="M45 24h14l7 14h16v9H56.500zM65.500 67H86v14H72.500z"/><path fill="url(#lgF)" fill-rule="evenodd" d="M22 24h23l11.500 23H82a4.500 4.500 0 0 0 0-9H66l-7-14h27c14 0 19 8 19 18 0 8-4 14-10 17 8 3 14 10 14 19 0 12-8 19-21 19H58zM65.500 67H86a7 7 0 0 1 0 14H72.500z"/></g>
</svg></body></html>
EOF
pngs=()
for s in 16 24 32 48 64 256; do
  for try in 1 2 3 4; do   # headless Edge sometimes never exits: give up after 40 s and try again with a fresh profile
    rm -f "$T/$s.png"
    timeout 40 "$EDGE" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --default-background-color=00000000 --window-size=$s,$s --virtual-time-budget=2000 \
      --user-data-dir="$(cygpath -m /tmp/bh_edge_profile_icon_$s$try)" --screenshot="$(cygpath -m "$T/$s.png")" "file:///$(cygpath -m "$T/logo.html")" >/dev/null 2>&1
    [ -s "$T/$s.png" ] && break
  done
  [ -s "$T/$s.png" ] || { echo "could not render the $s px logo"; exit 1; }
  pngs+=("$(cygpath -m "$T/$s.png")")
done
"$PY" "$(cygpath -m "$D/desktop/make_icon.py")" "${pngs[@]}"
