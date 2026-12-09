import re
p='/mnt/d/_mk/blockhex/src/topo.js'
s=open(p,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    assert s.count(a)>=1, a
    if cnt: assert s.count(a)==cnt, (a, s.count(a))
    s=s.replace(a,b)
rep("  BH.ekey = ekey; BH.fkey = fkey; BH.parseKey = parseKey;",
"""  // block-local 4-vertex loop -> loop without the repeated vertices of a degenerate block
  const loopOf = l4 => l4.filter((v, i) => v !== l4[(i + 3) % 4]);
  const fkey4 = l4 => fkey(loopOf(l4));
  BH.ekey = ekey; BH.fkey = fkey; BH.parseKey = parseKey;""")
rep("    return { verts: {}, blocks: {}, eN: {}, eLaw: {}, eA: {}, fA: {}, nv: 1, nb: 1, defN: 10 };\n  }",
    "    return { verts: {}, blocks: {}, eN: {}, eLaw: {}, eA: {}, fA: {}, nv: 1, nb: 1, defN: 10, f2: {}, fe: {}, nf: 1, grp: {} };\n  }\n  BH.emptyState = emptyState;")
rep("      if (f.blocks.length !== 1) throw new Error('只能拉伸外边界面');",
    "      if (f.blocks.length !== 1) throw new Error('只能拉伸外边界面');\n      if (f.loop.length !== 4) throw new Error('退化的三角形面不能拉伸');")
rep("          if (hit.has(bid)) {\n            const h = hit.get(bid);",
    "          if (DIRS[found.d].some(([i, j]) => bv[i] === bv[j])) throw new Error('切分层经过退化块 B' + bid + ' 的收拢方向，无法切分');\n          if (hit.has(bid)) {\n            const h = hit.get(bid);")
rep("            const src = ekey(p0x, p0y), ck = ekey(ms[x], ms[y]);\n            if (st.eN[src] != null) st.eN[ck] = st.eN[src];",
    "            if (ms[x] === ms[y]) continue;\n            const src = ekey(p0x, p0y), ck = ekey(ms[x], ms[y]);\n            if (st.eN[src] != null) st.eN[ck] = st.eN[src];")
rep("            const S = st.fA[fkey([p0x, p1x, p1y, p0y])];", "            const S = st.fA[fkey4([p0x, p1x, p1y, p0y])];")
rep("              st.fA[fkey([p0x, ms[x], ms[y], p0y])] = S;\n              st.fA[fkey([ms[x], p1x, p1y, ms[y]])] = S;",
    "              st.fA[fkey4([p0x, ms[x], ms[y], p0y])] = S;\n              st.fA[fkey4([ms[x], p1x, p1y, ms[y]])] = S;")
rep("      nl = Math.max(1, nl | 0);\n      const bf = [];",
    "      nl = Math.max(1, nl | 0);\n      for (const b of B) if (this.isDegenerate(b)) throw new Error('退化块 B' + b + ' 不能做 O 型切分');\n      const bf = [];")
rep("          for (let i = 0; i < 4; i++) setE(ekey(f.loop[i], f.loop[(i + 1) % 4]), true);",
    "          for (let i = 0; i < f.loop.length; i++) setE(ekey(f.loop[i], f.loop[(i + 1) % f.loop.length]), true);")
rep("          for (let i = 0; i < 4 && ok; i++) {\n            const a = st.eA[ekey(f.loop[i], f.loop[(i + 1) % 4])];",
    "          for (let i = 0; i < f.loop.length && ok; i++) {\n            const a = st.eA[ekey(f.loop[i], f.loop[(i + 1) % f.loop.length])];")
rep("      for (const [k, f] of D.faces) if (f.blocks.length === 1) {\n        faces.push(k);\n        for (let i = 0; i < 4; i++) { verts.add(f.loop[i]); edges.add(ekey(f.loop[i], f.loop[(i + 1) % 4])); }",
    "      for (const [k, f] of D.faces) if (f.blocks.length === 1 || (!f.blocks.length && f.f2 != null)) {\n        faces.push(k);\n        for (let i = 0; i < f.loop.length; i++) { verts.add(f.loop[i]); edges.add(ekey(f.loop[i], f.loop[(i + 1) % f.loop.length])); }")
# merge pair
a=s.index("    _mergePair(keep, drop) {"); b=s.index("    // Magix3D snapVertices")
s=s[:a]+"""    _mergePair(keep, drop) {
      const st = this.st;
      if (keep === drop) return;
      const sub = v => v === drop ? keep : v;
      for (const id in st.blocks) st.blocks[id].v = st.blocks[id].v.map(sub);
      for (const id in st.f2) {
        const f = st.f2[id]; f.v = f.v.map(sub);
        if (new Set(f.v).size !== 4) throw new Error('合并会让二维面退化');
      }
      const rekey = (mp, isFace) => {
        for (const k of Object.keys(mp)) {
          const ids = parseKey(k);
          if (!ids.includes(drop)) continue;
          const n = [...new Set(ids.map(sub))];
          const nk = isFace ? fkey(n) : n.join('_') && ekey(n[0], n[1]);
          if (n.length >= (isFace ? 3 : 2) && mp[nk] == null) {
            mp[nk] = mp[k];
            if (!isFace && mp[nk] && mp[nk].from === drop) mp[nk].from = keep;
          }
          delete mp[k];
        }
      };
      rekey(st.eN, false); rekey(st.eLaw, false); rekey(st.eA, false); rekey(st.fA, true); rekey(st.fe, false);
      for (const n in st.grp) {
        const g = st.grp[n];
        g.v = [...new Set(g.v.map(sub))];
        g.e = [...new Set(g.e.map(k => parseKey(k).map(sub)).filter(q => q[0] !== q[1]).map(q => ekey(q[0], q[1])))];
        g.f = [...new Set(g.f.map(k => fkey([...new Set(parseKey(k).map(sub))])))];
      }
      if (!st.verts[keep].a && st.verts[drop].a) st.verts[keep].a = st.verts[drop].a;
      if (st.verts[drop].free) st.verts[keep].free = 1;
      delete st.verts[drop];
    }
    // after merging vertices: a block may stay a hexahedron, or degenerate the way Magix3D allows it -
    // one face collapsed to an edge (prism, 6 vertices) or to a point (pyramid, 5 vertices)
    _checkBlocks() {
      const st = this.st, seen = new Set();
      for (const id in st.blocks) {
        const v = st.blocks[id].v, nd = new Set(v).size;
        if (nd !== 8) {
          const ok = FACES.some(q => {
            const l = q.map(i => v[i]);
            if (nd === 5) return l[0] === l[1] && l[1] === l[2] && l[2] === l[3];
            return nd === 6 && l[0] !== l[2] && ((l[0] === l[1] && l[2] === l[3]) || (l[0] === l[3] && l[1] === l[2]));
          });
          if (!ok) throw new Error('块 B' + id + ' 会退化成不支持的形状：同一块内只能把一个面收拢成一条边（合并边，得到三棱柱）或一个点（合并面的 4 个顶点，得到四棱锥）');
          if (DIRS.some(prs => prs.every(([i, j]) => v[i] === v[j]))) throw new Error('块 B' + id + ' 会被压扁');
        }
        const k = fkey(v);
        if (seen.has(k)) throw new Error('合并后出现两个完全重合的块');
        seen.add(k);
      }
    }
"""+s[b:]
rep("          this._mergePair(keep, drop);\n        }\n      });\n    }\n    mergeVertices(keep, drop, mid)",
    "          this._mergePair(keep, drop);\n        }\n        this._checkBlocks();\n      });\n    }\n    mergeVertices(keep, drop, mid)")
rep("        if (!n) throw new Error('容差内没有重合的顶点');", "        if (!n) throw new Error('容差内没有重合的顶点');\n        this._checkBlocks();")
rep("return t <= 0 || t >= 1 ? V.lerp(a, b, (i + 1) / (n + 1))", "return t <= 0 || t >= 1 ? V.lerp(a, b, (n - i) / (n + 1))")
rep("    setGroup(bids, name) {\n      return this.commit('设置分组', () => { for (const b of bids) this.st.blocks[b].g = name; });\n    }",
    "    setGroup(bids, name) { return this.editGroup('set', { blocks: bids }, name); }")
rep("      this.st.eA = {}; this.st.fA = {};\n      this.undoStack", "      this.st.eA = {}; this.st.fA = {};\n      this._d = null;\n      this.undoStack")
rep("    loadState(st) { this.st = st;", "    loadState(st) { this.st = Object.assign(emptyState(), st);")
open(p,'w',encoding='utf-8').write(s)
print('ok')
