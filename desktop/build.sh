#!/bin/bash
# Builds dist/BlockHex.exe: the WebView2 host (host.cpp) with the packed BlockHex.html embedded as a resource.
# Run from Git Bash after build.py. Needs Visual Studio 2019 (C++ tools, x64) and, the first time, access to
# api.nuget.org to fetch the WebView2 SDK into build/webview2 (headers + static loader, not stored in the repository).
set -e
D=$(cd "$(dirname "$0")/.." && pwd)
SDKVER=1.0.4370.26
SDK=$D/build/webview2
O=$D/build/desktop
mkdir -p "$O" "$D/dist"
if [ ! -f "$SDK/build/native/x64/WebView2LoaderStatic.lib" ]; then
  echo "fetching WebView2 SDK $SDKVER"
  mkdir -p "$SDK"
  curl -sL -m 600 -o "$SDK/sdk.zip" "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$SDKVER/microsoft.web.webview2.$SDKVER.nupkg"
  unzip -q -o "$SDK/sdk.zip" 'build/native/include/*' 'build/native/x64/*' LICENSE.txt -d "$SDK"
fi
VCVARS=$(ls "/c/Program Files (x86)/Microsoft Visual Studio/2019/"*/VC/Auxiliary/Build/vcvars64.bat 2>/dev/null | head -1)
[ -n "$VCVARS" ] || { echo "Visual Studio 2019 (vcvars64.bat) not found"; exit 1; }
cp "$D/BlockHex.html" "$D/desktop/page.html"
w() { cygpath -w "$1"; }
cat > "$O/build.bat" <<EOF
@echo off
call "$(w "$VCVARS")" >nul || exit /b 1
cd /d "$(w "$D/desktop")" || exit /b 1
rc /nologo /fo "$(w "$O/app.res")" app.rc || exit /b 1
cl /nologo /std:c++17 /O2 /MT /EHsc /W3 /utf-8 /DUNICODE /D_UNICODE /I "$(w "$SDK/build/native/include")" /Fo"$(w "$O")\\\\" host.cpp "$(w "$O/app.res")" ^
  /link /SUBSYSTEM:WINDOWS /MANIFEST:NO /OUT:"$(w "$D/dist/BlockHex.exe")" "$(w "$SDK/build/native/x64/WebView2LoaderStatic.lib")" ^
  user32.lib gdi32.lib ole32.lib oleaut32.lib shell32.lib shlwapi.lib comdlg32.lib advapi32.lib version.lib || exit /b 1
EOF
( cd "$O" && MSYS_NO_PATHCONV=1 cmd.exe /c build.bat ) 2>&1 | iconv -f GBK -t UTF-8 -c
rm -f "$D/desktop/page.html"
ls -la "$D/dist/BlockHex.exe"
