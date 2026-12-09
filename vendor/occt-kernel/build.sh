#!/bin/bash
# Rebuilds vendor/occt-import-js.{js,wasm} with the exact projection kernel (run inside WSL / Linux, as root or not).
#   wsl -d Ubuntu-22.04 -u root -e bash /mnt/d/_mk/blockhex/vendor/occt-kernel/build.sh [repo-dir] [work-dir]
# Needs git, cmake, make, python3 and network access to github.com and storage.googleapis.com (emsdk).
# Upstream: https://github.com/kovacsv/occt-import-js (LGPL-2.1) at the commit below, which bundles OCCT as a
# submodule; opencascade.org's git is not reachable from here, so OCCT is taken from its GitHub mirror at the
# submodule's commit. Emscripten is the version upstream builds with.
set -e
REPO=${1:-/mnt/d/_mk/blockhex}
WORK=${2:-/root/occwasm}
UPSTREAM=41e4708
OCCT=d2abb6d844231cb8f29be6894440874a4700e4a5
EMSDK=3.1.69
K=$REPO/vendor/occt-kernel
mkdir -p $WORK && cd $WORK
if [ ! -d occt-import-js ]; then
  git clone https://github.com/kovacsv/occt-import-js && git -C occt-import-js checkout -q $UPSTREAM
fi
if [ ! -f occt-import-js/occt/src/gp/gp_Pnt.hxx ]; then
  [ -f occt.tar.gz ] && gzip -t occt.tar.gz 2>/dev/null || curl -L -C - --retry 20 --retry-all-errors -o occt.tar.gz https://codeload.github.com/Open-Cascade-SAS/OCCT/tar.gz/$OCCT
  mkdir -p occt-import-js/occt && tar -xzf occt.tar.gz -C occt-import-js/occt --strip-components=1
fi
if [ ! -d emsdk/upstream/emscripten ]; then
  [ -d emsdk ] || git clone --depth 1 https://github.com/emscripten-core/emsdk.git
  (cd emsdk && ./emsdk install $EMSDK && ./emsdk activate $EMSDK)
fi
source emsdk/emsdk_env.sh > /dev/null 2>&1
cd occt-import-js
git checkout -q -- occt-import-js/src
cp $K/exact-kernel.hpp $K/exact-kernel.cpp occt-import-js/src/
python3 $K/patch_upstream.py
emcmake cmake -B build/wasm -G "Unix Makefiles" -DEMSCRIPTEN=1 -DCMAKE_BUILD_TYPE=Release . > build_configure.log 2>&1
emmake make -C build/wasm -j${JOBS:-$(nproc)} > build_make.log 2>&1 || { tail -40 build_make.log; exit 1; }
ls -la build/wasm/Release/
cp build/wasm/Release/occt-import-js.js build/wasm/Release/occt-import-js.wasm $REPO/vendor/
echo BUILD_OK
