#!/usr/bin/env python3
"""Writes desktop/app.ico from PNG renderings of the logo (PNG-in-ICO, Windows Vista and later).

usage: make_icon.py <16.png> <32.png> <48.png> <256.png> ...   (square PNGs; make_icon.sh renders them with headless Edge)
"""
import os, struct, sys

imgs = []
for p in sys.argv[1:]:
    d = open(p, 'rb').read()
    assert d[:8] == b'\x89PNG\r\n\x1a\n', p
    w, h = struct.unpack('>II', d[16:24])
    assert w == h and w <= 256, (p, w, h)
    imgs.append((w, d))
out = struct.pack('<HHH', 0, 1, len(imgs))
off = 6 + 16 * len(imgs)
for w, d in imgs:
    out += struct.pack('<BBBBHHII', w % 256, w % 256, 0, 0, 1, 32, len(d), off)
    off += len(d)
for _, d in imgs:
    out += d
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app.ico')
open(dst, 'wb').write(out)
print(dst, len(out), [w for w, _ in imgs])
