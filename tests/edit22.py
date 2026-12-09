p='/mnt/d/_mk/blockhex/src/topo.js'
s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert s.count(a)==1, (a, s.count(a))
    s=s.replace(a,b)
a=s.index("    // ---------- split along an edge (whole sheet) ----------"); b=s.index("    // ---------- O-grid ----------")
t=open('/mnt/d/_mk/blockhex/tests/topo_split.js.txt',encoding='utf-8').read().replace("        void na; void nb;\n","").replace("      const na = this.blockN(b1), nb = this.blockN(b2);\n","")
t=t.replace("        st.verts[m].free = 0;\n","        delete st.verts[m].free;\n").replace(
"      for (const tk in st.tile || {}) if",
"      if ([...D.edges.values()].filter(e => e.a === m || e.b === m).length !== 2) throw new Error('顶点 N' + m + ' 上不止这两条边，不能接合');\n      for (const tk in st.tile || {}) if")
t=t.replace("        A.v = A.v.map(v => common.includes(v) ? far(v) : v);\n","        A.v = A.v.map(v => common.includes(v) ? far(v) : v);\n        delete A.r;\n")
s=s[:a]+t+s[b:]
a=s.index("    derive() {"); b=s.index("    normalize() {")
s=s[:a]+"""    derive() {
      if (this._d) return this._d;
      const st = this.st, edges = new Map(), faces = new Map(), vBlocks = new Map(), used = new Set(), lE = new Set(), lF = new Set();
      const chain = st.chain || {}, tile = st.tile || {};
      const edgeK = k => {
        if (!edges.has(k)) { const [a, b] = parseKey(k); edges.set(k, { key: k, a, b, blocks: [], faces: [] }); }
        return edges.get(k);
      };
      // a logical edge is one edge, or the edges of its chain when it has been cut without cutting its owner
      const segs = (x, y) => {
        lE.add(ekey(x, y));
        const c = chain[ekey(x, y)];
        if (!c) return [ekey(x, y)];
        const p = [Math.min(x, y), ...c, Math.max(x, y)];
        c.forEach(v => used.add(v));
        return p.slice(1).map((v, i) => ekey(p[i], v));
      };
      const parent = new Map();
      const find = k => { let r = k; while (parent.get(r) !== r) r = parent.get(r); let c = k; while (parent.get(c) !== r) { const n = parent.get(c); parent.set(c, r); c = n; } return r; };
      const union = keys => { for (const k of keys) if (!parent.has(k)) parent.set(k, k); for (let q = 1; q < keys.length; q++) { const r0 = find(keys[0]), r = find(keys[q]); if (r !== r0) parent.set(r, r0); } };
      const face = loop => {
        const k = fkey(loop), n = loop.length;
        if (!faces.has(k)) {
          faces.set(k, { key: k, loop, blocks: [] });
          const plain = [];
          for (let i = 0; i < n; i++) {
            const sk = segs(loop[i], loop[(i + 1) % n]);
            for (const q of sk) edgeK(q).faces.push(k);
            plain.push(sk.length === 1 ? sk[0] : null);
          }
          // opposite sides of a quadrangle carry the same number of segments
          if (n === 4) for (const [i, j] of [[0, 2], [1, 3]]) if (plain[i] && plain[j]) union([plain[i], plain[j]]);
        }
        return faces.get(k);
      };
      // a logical face is one face, or the faces paving it
      const lface = (loop, fn) => {
        const k = fkey(loop);
        lF.add(k);
        if (tile[k]) for (const lf of tile[k]) { lf.forEach(v => used.add(v)); fn(face(lf)); } else fn(face(loop));
      };
      for (const id in st.blocks) {
        const b = st.blocks[id], bid = b.id;
        for (const v of new Set(b.v)) { if (!vBlocks.has(v)) vBlocks.set(v, []); vBlocks.get(v).push(bid); used.add(v); }
        // a degenerate block has merged vertices: its collapsed edges do not exist, a face collapsed to an edge or a point neither
        for (let d = 0; d < 3; d++) {
          const ks = [];
          for (const [i, j] of DIRS[d]) if (b.v[i] !== b.v[j]) {
            const sk = segs(b.v[i], b.v[j]);
            for (const k of sk) { const e = edgeK(k); if (!e.blocks.includes(bid)) e.blocks.push(bid); }
            if (sk.length === 1) ks.push(sk[0]);
          }
          union([...new Set(ks)]);
        }
        for (const f of FACES) {
          const loop = loopOf(f.map(i => b.v[i]));
          if (loop.length >= 3) lface(loop, F => F.blocks.push(bid));
        }
      }
      // 2D faces and free edges (entities that belong to no block)
      for (const id in st.f2 || {}) {
        const f = st.f2[id];
        f.v.forEach(v => used.add(v));
        lface(f.v, F => { if (fkey(F.loop) === fkey(f.v)) F.f2 = f.id; else (F.in2 = F.in2 || []).push(f.id); });
      }
      for (const k in st.fe || {}) { const e = edgeK(k); e.free = true; used.add(e.a); used.add(e.b); }
      for (const k of edges.keys()) if (!parent.has(k)) parent.set(k, k);
      // sheets: classes of topologically parallel edges
      const classes = new Map();
      for (const k of edges.keys()) { const r = find(k); if (!classes.has(r)) classes.set(r, []); classes.get(r).push(k); edges.get(k).cls = r; }
      this._d = { edges, faces, vBlocks, classes, used, lE, lF };
      return this._d;
    }

"""+s[b:]
rep("""      const st = this.st;
      let D = this.derive();
      for (const id in st.verts) if (!D.used.has(+id)""","""      const st = this.st;
      let D = this.derive();
      // chains and tiles whose owner is gone
      let stale = false;
      for (const k in st.tile || {}) if (!D.lF.has(k)) { delete st.tile[k]; stale = true; }
      if (stale) { this._d = null; D = this.derive(); stale = false; }
      for (const k in st.chain || {}) if (!D.lE.has(k)) { delete st.chain[k]; stale = true; }
      if (stale) { this._d = null; D = this.derive(); }
      for (const id in st.verts) if (!D.used.has(+id)""")
rep("    N(key) { const n = this.st.eN[key]; return n != null ? n : this.st.defN; }",
"""    // number of segments of an edge; for a composite edge the sum over its chain
    N(key) {
      const c = this.st.chain && this.st.chain[key];
      if (c) { const [a, b] = parseKey(key); return this.segKeys(a, b).reduce((s, k) => s + this.N(k), 0); }
      const n = this.st.eN[key];
      return n != null ? n : this.st.defN;
    }""")
rep("defN: 10, f2: {}, fe: {}, nf: 1, grp: {} };", "defN: 10, f2: {}, fe: {}, nf: 1, grp: {}, chain: {}, tile: {} };")
rep("          const nk = isFace ? fkey(n) : n.join('_') && ekey(n[0], n[1]);", "          const nk = isFace ? fkey(n) : ekey(n[0], n[1]);")
# merge: chains and tiles follow the renamed vertex
rep("      rekey(st.eN, false); rekey(st.eLaw, false); rekey(st.eA, false); rekey(st.fA, true); rekey(st.fe, false);",
"""      rekey(st.eN, false); rekey(st.eLaw, false); rekey(st.eA, false); rekey(st.fA, true); rekey(st.fe, false);
      for (const k of Object.keys(st.chain || {})) {
        const [x, y] = parseKey(k), path = this._path(x, y).map(sub).filter((v, i, arr) => !i || v !== arr[i - 1]);
        delete st.chain[k];
        if (path.length > 2 && path[0] !== path[path.length - 1]) this._setPath(path);
      }
      for (const k of Object.keys(st.tile || {})) {
        const lv = st.tile[k].map(lf => lf.map(sub));
        delete st.tile[k];
        if (lv.every(lf => new Set(lf).size === 4)) st.tile[fkey([...new Set(parseKey(k).map(sub))])] = lv;
      }""")
open(p,'w',encoding='utf-8').write(s)
print('ok')
