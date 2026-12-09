p='/mnt/d/_mk/blockhex/src/mesh.js'
s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert s.count(a)==1, (a, s.count(a))
    s=s.replace(a,b)
a=s.index("  BH.generateMesh = function"); b=s.index("  BH.updateQuality = function")
s=s[:a]+open('/mnt/d/_mk/blockhex/tests/gen_mesh.js.txt',encoding='utf-8').read()+s[b:]
# quality: corners on a collapsed edge are skipped
rep("      const sj = l > 0 ? det / l : -1;\n      if (sj < mn) mn = sj;",
    "      if (!(l > 0)) continue;\n      const sj = det / l;\n      if (sj < mn) mn = sj;")
rep("    return mn;\n  }\n", "    return mn === Infinity ? 0 : mn;\n  }\n")
rep("        const q = f.map(i => mesh.hex[8 * e + i]), k = q.slice().sort((a, b) => a - b).join('_');\n",
    "        const q = f.map(i => mesh.hex[8 * e + i]), k = q.slice().sort((a, b) => a - b).join('_');\n        if (new Set(q).size < 3) continue;\n")
rep("    return [...map.values()];\n  };",
    "    const out = [...map.values()];\n    if (!keep) for (let i = 0; i < (mesh.nq || 0); i++) out.push({ q: Array.from(mesh.quad.subarray(4 * i, 4 * i + 4)), e: -1 });\n    return out;\n  };")
a=s.index("    const groups = [], pidOf = {};"); b=s.index("  BH.exportVTK = function")
s=s[:a]+"""    const groups = [], pidOf = {}, st = model.st;
    for (const bid in mesh.blockInfo) {
      const g = st.blocks[bid].g || '';
      if (!groups.includes(g)) groups.push(g);
      pidOf[bid] = groups.indexOf(g) + 1;
    }
    const shells = [], shellOf = {};
    for (const id of new Set(mesh.quadFace || [])) {
      const g = st.f2[id].g || '';
      if (!shells.includes(g)) shells.push(g);
      shellOf[id] = groups.length + shells.indexOf(g) + 1;
    }
    const L = [], card = (name, vals) => {
      // free number of fields: 8 per line after the name, continuation lines start with '+'
      for (let i = 0; i < vals.length; i += 8) L.push((i ? '+       ' : name.padEnd(8)) + vals.slice(i, i + 8).map(f8).join('') + (i + 8 < vals.length ? '+' : ''));
    };
    const els = [], cnt = { hex: 0, penta: 0, pyr: 0 };
    for (let e = 0; e < mesh.ne; e++) {
      const sh = BH.elemShape(mesh, e);
      if (!sh) throw new Error('第 ' + (e + 1) + ' 个单元退化成了不支持的形状，无法导出');
      els.push(sh); cnt[sh.type]++;
    }
    L.push('$ BlockHex structured hexahedral mesh', '$ nodes=' + mesh.nn + ' hexa=' + cnt.hex + (cnt.penta ? ' penta=' + cnt.penta : '') + (cnt.pyr ? ' pyram=' + cnt.pyr : '') + (mesh.nq ? ' quad=' + mesh.nq : ''), 'SOL 101', 'CEND', 'BEGIN BULK');
    groups.forEach((g, i) => {
      L.push('$ group ' + (i + 1) + ': ' + (g || '(default)'));
      L.push('PSOLID  ' + f8(i + 1) + f8(1));
    });
    shells.forEach((g, i) => {
      L.push('$ shell group ' + (groups.length + i + 1) + ': ' + (g || '(default)'));
      L.push('PSHELL  ' + f8(groups.length + i + 1) + f8(1) + f8(opts.t || '1.0'));
    });
    L.push('MAT1    ' + f8(1) + f8(opts.E || '2.1+5') + f8('') + f8(opts.nu || '0.3') + f8(opts.rho || '7.85-9'));
    for (let n = 0; n < mesh.nn; n++) {
      L.push('GRID*   ' + String(n + 1).padStart(16) + ''.padStart(16) + f16(mesh.X[3 * n]) + f16(mesh.X[3 * n + 1]) + '*');
      L.push('*       ' + f16(mesh.X[3 * n + 2]));
    }
    els.forEach((sh, e) => {
      const pid = pidOf[mesh.hexBlock[e]], ids = sh.n.map(n => n + 1);
      if (sh.type === 'hex') {
        L.push('CHEXA   ' + f8(e + 1) + f8(pid) + ids.slice(0, 6).map(f8).join('') + '+');
        L.push('+       ' + f8(ids[6]) + f8(ids[7]));
      } else card(sh.type === 'penta' ? 'CPENTA' : 'CPYRAM', [e + 1, pid].concat(ids));
    });
    for (let i = 0; i < (mesh.nq || 0); i++) card('CQUAD4', [mesh.ne + i + 1, shellOf[mesh.quadFace[i]]].concat(Array.from(mesh.quad.subarray(4 * i, 4 * i + 4)).map(n => n + 1)));
    // groups of vertices / edges / faces: node sets, and the extra groups of the blocks as element sets
    let sid = 0;
    for (const name of Object.keys(st.grp || {}).sort()) {
      const g = st.grp[name], ns = new Set();
      g.v.forEach(v => { if (mesh.vnode.has(v)) ns.add(mesh.vnode.get(v)); });
      g.e.forEach(k => (mesh.egrid.get(k) || []).forEach(n => ns.add(n)));
      g.f.forEach(k => { const fg = mesh.fgrid.get(k); if (fg) fg.ids.forEach(n => ns.add(n)); });
      if (!ns.size) continue;
      L.push('$ node set ' + (++sid) + ': ' + name);
      card('SET1', [sid].concat([...ns].sort((a, b) => a - b).map(n => n + 1)));
    }
    const extra = {};
    for (const bid in mesh.blockInfo) for (const name of st.blocks[bid].gx || []) (extra[name] || (extra[name] = [])).push(+bid);
    for (const name of Object.keys(extra).sort()) {
      const es = [];
      for (let e = 0; e < mesh.ne; e++) if (extra[name].includes(mesh.hexBlock[e])) es.push(e + 1);
      L.push('$ element set ' + (++sid) + ': ' + name);
      card('SET1', [sid].concat(es));
    }
    L.push('ENDDATA');
    return L.join('\n') + '\n';
  };

"""+s[b:]
rep("    L.push('CELLS ' + mesh.ne + ' ' + mesh.ne * 9);\n    for (let e = 0; e < mesh.ne; e++) L.push('8 ' + Array.from(mesh.hex.subarray(8 * e, 8 * e + 8)).join(' '));\n    L.push('CELL_TYPES ' + mesh.ne);\n    for (let e = 0; e < mesh.ne; e++) L.push('12');",
"""    // VTK wedges list their first triangle the other way round than Nastran CPENTA
    const els = [];
    for (let e = 0; e < mesh.ne; e++) {
      const sh = BH.elemShape(mesh, e) || { type: 'hex', n: Array.from(mesh.hex.subarray(8 * e, 8 * e + 8)) };
      els.push(sh.type === 'penta' ? { t: 13, n: [sh.n[0], sh.n[2], sh.n[1], sh.n[3], sh.n[5], sh.n[4]] } : { t: sh.type === 'pyr' ? 14 : 12, n: sh.n });
    }
    L.push('CELLS ' + mesh.ne + ' ' + els.reduce((a, x) => a + x.n.length + 1, 0));
    for (const x of els) L.push(x.n.length + ' ' + x.n.join(' '));
    L.push('CELL_TYPES ' + mesh.ne);
    for (const x of els) L.push(String(x.t));""")
open(p,'w',encoding='utf-8').write(s)
print('ok')
