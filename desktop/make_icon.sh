#!/bin/bash
# Renders the logo (the i-logo symbol of src/index.html) with headless Edge and packs desktop/app.ico.
# Only needed when the logo changes; app.ico is stored in the repository.
D=$(cd "$(dirname "$0")/.." && pwd)
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
PY=${PYTHON:-python3}
T=$D/build/icon; mkdir -p "$T"
cat > "$T/logo.html" <<'EOF'
<!DOCTYPE html><html><body style="margin:0;background:transparent;overflow:hidden">
<svg viewBox="0 0 32 32" style="display:block;width:100vw;height:100vh">
<path fill="#3d74d9" d="M16 3 28 9.5v13L16 29 4 22.5v-13z"/>
<path fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" d="M4 9.5 16 16l12-6.5M16 16v13M10 6.2l12 6.6v13M22 6.2 10 12.8v13"/>
</svg></body></html>
EOF
pngs=()
for s in 16 24 32 48 64 256; do
  "$EDGE" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --default-background-color=00000000 --window-size=$s,$s \
    --user-data-dir="$(cygpath -m /tmp/bh_edge_profile_icon)" --screenshot="$(cygpath -m "$T/$s.png")" "file:///$(cygpath -m "$T/logo.html")" >/dev/null 2>&1
  pngs+=("$(cygpath -m "$T/$s.png")")
done
"$PY" "$(cygpath -m "$D/desktop/make_icon.py")" "${pngs[@]}"
