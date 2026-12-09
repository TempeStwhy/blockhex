(function (G) {
  'use strict';
  const BH = G.BH, V = BH.V;

  // local hex numbering (same as VTK / Nastran CHEXA)
  const DIRS = [
    [[0, 1], [3, 2], [4, 5], [7, 6]],
    [[0, 3], [1, 2], [4, 7], [5, 6]],
    [[0, 4], [1, 5], [2, 6], [3, 7]]
  ];
  const PAIR_LOOP = [[0, 1, 3, 2], [0, 1, 3, 2], [0, 1, 2, 3]];
  const FACES = [[0, 3, 7, 4], [1, 2, 6, 5], [0, 1, 5, 4], [3, 2, 6, 7], [0, 1, 2, 3], [4, 5, 6, 7]];
  BH.DIRS = DIRS; BH.FACES = FACES;

  const ekey = (a, b) => a < b ? a + '_' + b : b + '_' + a;
  const fkey = v => v.slice().sort((a, b) => a - b).join('_');
  const parseKey = k => k.split('_').map(Number);
  BH.ekey = ekey; BH.fkey = fkey; BH.parseKey = parseKey;

  function emptyState() {
    return { verts: {}, blocks: {}, eN: {}, eLaw: {}, eA: {}, fA: {}, nv: 1, nb: 1, defN: 10 };
  }

  class Model {
    constructor() {
      this.geom = BH.emptyGeometry();
      this.sources = []; this.joins = [];
      this.st = emptyState();
      this.undoStack = []; this.redoStack = [];
      this.mesh = null; this.log = []; this._d = null;
    }

    // ---------- bookkeeping ----------
    commit(label, fn) {
      const snap = JSON.stringify(this.st);
      try {
        const r = fn();
        this._d = null;
        this.normalize();
        this.undoStack.push({ st: snap, mesh: this.mesh }); this.redoStack.length = 0;
        this.mesh = null; this.log.push(label);
        return r;
      } catch (e) {
        this.st = JSON.parse(snap); this._d = null;
        throw e;
      }
    }
    // mesh-only operations are undo steps too; the mesh is kept by reference, so fn must replace it rather than edit it in place
    commitMesh(fn) {
      const entry = { st: JSON.stringify(this.st), mesh: this.mesh };
      try {
        const r = fn();
        if (this.mesh !== entry.mesh) { this.undoStack.push(entry); this.redoStack.length = 0; }
        return r;
      } catch (e) {
        this.mesh = entry.mesh;
        throw e;
      }
    }
    _swap(from, to) {
      if (!from.length) return false;
      to.push({ st: JSON.stringify(this.st), mesh: this.mesh });
      const e = from.pop();
      this.st = JSON.parse(e.st); this._d = null; this.mesh = e.mesh;
      return true;
    }
    undo() { return this._swap(this.undoStack, this.redoStack); }
    redo() { return this._swap(this.redoStack, this.undoStack); }

    derive() {
      if (this._d) return this._d;
      const edges = new Map(), faces = new Map(), vBlocks = new Map();
      for (const id in this.st.blocks) {
        const b = this.st.blocks[id], bid = b.id;
        for (const v of b.v) { if (!vBlocks.has(v)) vBlocks.set(v, []); vBlocks.get(v).push(bid); }
        for (let d = 0; d < 3; d++) for (const [i, j] of DIRS[d]) {
          const k = ekey(b.v[i], b.v[j]);
          if (!edges.has(k)) edges.set(k, { key: k, a: Math.min(b.v[i], b.v[j]), b: Math.max(b.v[i], b.v[j]), blocks: [], faces: [] });
          edges.get(k).blocks.push(bid);
        }
        for (const f of FACES) {
          const loop = f.map(i => b.v[i]), k = fkey(loop);
          if (!faces.has(k)) {
            faces.set(k, { key: k, loop, blocks: [] });
            for (let i = 0; i < 4; i++) edges.get(ekey(loop[i], loop[(i + 1) % 4])).faces.push(k);
          }
          faces.get(k).blocks.push(bid);
        }
      }
      // sheets: classes of topologically parallel edges
      const parent = new Map();
      const find = k => { let r = k; while (parent.get(r) !== r) r = parent.get(r); let c = k; while (parent.get(c) !== r) { const n = parent.get(c); parent.set(c, r); c = n; } return r; };
      for (const k of edges.keys()) parent.set(k, k);
      for (const id in this.st.blocks) {
        const v = this.st.blocks[id].v;
        for (let d = 0; d < 3; d++) {
          const r0 = find(ekey(v[DIRS[d][0][0]], v[DIRS[d][0][1]]));
          for (let q = 1; q < 4; q++) { const r = find(ekey(v[DIRS[d][q][0]], v[DIRS[d][q][1]])); if (r !== r0) parent.set(r, r0); }
        }
      }
      const classes = new Map();
      for (const k of edges.keys()) { const r = find(k); if (!classes.has(r)) classes.set(r, []); classes.get(r).push(k); edges.get(k).cls = r; }
      this._d = { edges, faces, vBlocks, classes };
      return this._d;
    }

    normalize() {
      const st = this.st;
      let D = this.derive();
      for (const id in st.verts) if (!D.vBlocks.has(+id)) delete st.verts[id];
      for (const m of [st.eN, st.eLaw, st.eA]) for (const k in m) if (!D.edges.has(k)) delete m[k];
      for (const k in st.fA) if (!D.faces.has(k)) delete st.fA[k];
      for (const [, keys] of D.classes) {
        let n = null;
        for (const k of keys) if (st.eN[k] != null) { n = st.eN[k]; break; }
        if (n != null) for (const k of keys) st.eN[k] = n;
      }
    }

    N(key) { const n = this.st.eN[key]; return n != null ? n : this.st.defN; }
    vp(id) { return this.st.verts[id].p; }

    // ---------- geometry helpers ----------
    assocProject(a, p) {
      if (!a) return p;
      if (a.t === 'P') return this.geom.points[a.id].p.slice();
      if (a.t === 'C') return BH.curveProject(this.geom.curves[a.id], p).p;
      return BH.surfProject(this.geom.surfaces[a.id], p);
    }

    // points of an edge at parameters ts (0 = pa, 1 = pb), following its association
    edgeShape(pa, pb, a, ts) {
      const geom = this.geom;
      if (a && a.t === 'C') {
        const c = geom.curves[a.id];
        const A = BH.curveProject(c, pa), B = BH.curveProject(c, pb);
        let d = B.s - A.s;
        if (c.closed) { if (d > 0.5) d -= 1; else if (d <= -0.5) d += 1; }
        const oa = V.sub(pa, A.p), ob = V.sub(pb, B.p);
        return ts.map(t => V.add(BH.curveEval(c, A.s + t * d), V.lerp(oa, ob, t)));
      }
      if (a && a.t === 'S') {
        const s = geom.surfaces[a.id];
        const qa = BH.surfProject(s, pa), qb = BH.surfProject(s, pb);
        const oa = V.sub(pa, qa), ob = V.sub(pb, qb);
        const m = Math.max(40, 4 * ts.length), poly = [], cum = [0];
        for (let i = 0; i <= m; i++) {
          poly.push(BH.surfProject(s, V.lerp(pa, pb, i / m)));
          if (i) cum.push(cum[i - 1] + V.dist(poly[i - 1], poly[i]));
        }
        const L = cum[m];
        return ts.map(t => {
          if (!(L > 0)) return V.lerp(pa, pb, t);
          const target = t * L;
          let lo = 0, hi = m;
          while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= target) lo = mid; else hi = mid; }
          const seg = cum[hi] - cum[lo];
          const q = BH.surfProject(s, V.lerp(poly[lo], poly[hi], seg > 0 ? (target - cum[lo]) / seg : 0));
          return V.add(q, V.lerp(oa, ob, t));
        });
      }
      return ts.map(t => V.lerp(pa, pb, t));
    }

    edgePolyline(key, nseg) {
      const [a, b] = parseKey(key), ts = [];
      const as = this.st.eA[key];
      const n = as ? (nseg || 24) : 1;
      for (let i = 0; i <= n; i++) ts.push(i / n);
      return this.edgeShape(this.vp(a), this.vp(b), as, ts);
    }

    edgeLength(key) {
      const pl = this.edgePolyline(key, 32);
      let L = 0;
      for (let i = 1; i < pl.length; i++) L += V.dist(pl[i - 1], pl[i]);
      return L;
    }

    // ---------- creation ----------
    _addVertex(p, a) {
      const id = this.st.nv++;
      this.st.verts[id] = { id, p: p.slice(), a: a || null };
      return id;
    }
    _orient(v) {
      const P = v.map(i => this.vp(i)), e = [0, 1, 2].map(d => {
        let s = [0, 0, 0];
        for (const [i, j] of DIRS[d]) s = V.add(s, V.sub(P[j], P[i]));
        return s;
      });
      return V.dot(V.cross(e[0], e[1]), e[2]) < 0 ? [v[4], v[5], v[6], v[7], v[0], v[1], v[2], v[3]] : v;
    }
    _addBlock(v, group) {
      const id = this.st.nb++;
      this.st.blocks[id] = { id, v: this._orient(v), g: group || '' };
      return id;
    }

    createBlockBox(mn, mx, group) {
      return this.commit('创建块', () => {
        const c = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
        const v = c.map(q => this._addVertex([q[0] ? mx[0] : mn[0], q[1] ? mx[1] : mn[1], q[2] ? mx[2] : mn[2]]));
        return this._addBlock(v, group);
      });
    }
    createBlockOnSolid(sid) {
      const s = this.geom.solids[sid];
      if (!s) throw new Error('没有这个几何体');
      return this.createBlockBox(s.bbox[0], s.bbox[1], 'V' + sid);
    }
    createBlockFromVertices(vids) {
      if (vids.length !== 8 || new Set(vids).size !== 8) throw new Error('需要按 底面4点+顶面4点 的顺序选 8 个不同顶点');
      return this.commit('由8个顶点建块', () => this._addBlock(vids.slice(), ''));
    }

    extrudeFace(fk, dist, n) {
      const D = this.derive(), f = D.faces.get(fk);
      if (!f) throw new Error('面不存在');
      if (f.blocks.length !== 1) throw new Error('只能拉伸外边界面');
      return this.commit('拉伸面生成块', () => {
        const P = f.loop.map(i => this.vp(i)), c = V.mean(P);
        const bc = V.mean(this.st.blocks[f.blocks[0]].v.map(i => this.vp(i)));
        let nrm = V.norm(V.cross(V.sub(P[2], P[0]), V.sub(P[3], P[1])));
        if (V.dot(nrm, V.sub(c, bc)) < 0) nrm = V.mul(nrm, -1);
        const nv = P.map(p => this._addVertex(V.add(p, V.mul(nrm, dist))));
        const id = this._addBlock(f.loop.concat(nv), this.st.blocks[f.blocks[0]].g);
        for (let i = 0; i < 4; i++) {
          this.st.eN[ekey(f.loop[i], nv[i])] = Math.max(1, n | 0);
          const src = ekey(f.loop[i], f.loop[(i + 1) % 4]);
          if (this.st.eN[src] != null) this.st.eN[ekey(nv[i], nv[(i + 1) % 4])] = this.st.eN[src];
        }
        return id;
      });
    }

    // ---------- split along an edge (whole sheet) ----------
    splitEdge(key, t) {
      const D = this.derive(), st = this.st;
      if (!D.edges.has(key)) throw new Error('边不存在');
      if (!(t > 1e-6 && t < 1 - 1e-6)) throw new Error('切分比例必须在 0 和 1 之间');
      const [a0, b0] = parseKey(key);
      const orient = new Map([[key, [a0, b0]]]), queue = [key], hit = new Map();
      while (queue.length) {
        const k = queue.pop(), [f, to] = orient.get(k);
        for (const bid of D.edges.get(k).blocks) {
          const bv = st.blocks[bid].v;
          let found = null;
          for (let d = 0; d < 3 && !found; d++) for (const [i, j] of DIRS[d]) {
            if (bv[i] === f && bv[j] === to) { found = { d, same: true }; break; }
            if (bv[i] === to && bv[j] === f) { found = { d, same: false }; break; }
          }
          if (hit.has(bid)) {
            const h = hit.get(bid);
            if (h.d !== found.d || h.same !== found.same) throw new Error('该切分层自相交，无法切分');
            continue;
          }
          hit.set(bid, found);
          for (const [i, j] of DIRS[found.d]) {
            const kk = ekey(bv[i], bv[j]);
            if (!orient.has(kk)) { orient.set(kk, found.same ? [bv[i], bv[j]] : [bv[j], bv[i]]); queue.push(kk); }
          }
        }
      }
      return this.commit('切分块', () => {
        const mid = new Map();
        for (const [k, [f, to]] of orient) {
          let a = st.eA[k] ? Object.assign({}, st.eA[k]) : null;
          if (!a) {
            const ss = new Set();
            for (const fk of D.edges.get(k).faces) if (st.fA[fk] != null) ss.add(st.fA[fk]);
            if (ss.size === 1) a = { t: 'S', id: [...ss][0] };
          }
          let p = this.edgeShape(this.vp(f), this.vp(to), st.eA[k], [t])[0];
          if (a && !st.eA[k]) p = this.assocProject(a, p);
          const m = this._addVertex(p, a);
          mid.set(k, m);
          const n = this.N(k), n1 = n >= 2 ? Math.min(n - 1, Math.max(1, Math.round(n * t))) : 1;
          st.eN[ekey(f, m)] = n1; st.eN[ekey(m, to)] = Math.max(1, n - n1);
          if (st.eA[k]) { st.eA[ekey(f, m)] = Object.assign({}, st.eA[k]); st.eA[ekey(m, to)] = Object.assign({}, st.eA[k]); }
          const law = st.eLaw[k];
          if (law) {
            const fromF = law.from === f;
            st.eLaw[ekey(f, m)] = Object.assign({}, law, { from: fromF ? f : m });
            st.eLaw[ekey(m, to)] = Object.assign({}, law, { from: fromF ? m : to });
          }
        }
        const created = [];
        for (const [bid, h] of hit) {
          const b = st.blocks[bid], old = b.v.slice(), pairs = DIRS[h.d];
          const ms = pairs.map(([i, j]) => mid.get(ekey(old[i], old[j])));
          const va = old.slice(), vb = old.slice();
          pairs.forEach(([i, j], q) => { va[j] = ms[q]; vb[i] = ms[q]; });
          const loop = PAIR_LOOP[h.d];
          for (let q = 0; q < 4; q++) {
            const x = loop[q], y = loop[(q + 1) % 4];
            const p0x = old[pairs[x][0]], p1x = old[pairs[x][1]], p0y = old[pairs[y][0]], p1y = old[pairs[y][1]];
            const src = ekey(p0x, p0y), ck = ekey(ms[x], ms[y]);
            if (st.eN[src] != null) st.eN[ck] = st.eN[src];
            if (st.eLaw[src]) st.eLaw[ck] = Object.assign({}, st.eLaw[src], { from: st.eLaw[src].from === p0x ? ms[x] : ms[y] });
            const S = st.fA[fkey([p0x, p1x, p1y, p0y])];
            if (S != null) {
              st.fA[fkey([p0x, ms[x], ms[y], p0y])] = S;
              st.fA[fkey([ms[x], p1x, p1y, ms[y]])] = S;
              st.eA[ck] = { t: 'S', id: S };
            }
          }
          b.v = va;
          const nid = st.nb++;
          st.blocks[nid] = { id: nid, v: vb, g: b.g };
          created.push(nid);
        }
        return { blocks: created, verts: [...mid.values()] };
      });
    }

    // ---------- O-grid ----------
    ogrid(bids, excl, k, nl) {
      const D = this.derive(), st = this.st;
      const B = new Set(bids.map(Number));
      if (!B.size) throw new Error('请先选择要做 O 型切分的块');
      if (!(k > 0.01 && k < 0.99)) throw new Error('O 型比例必须在 0 和 1 之间');
      nl = Math.max(1, nl | 0);
      const bf = [];
      for (const [fk, f] of D.faces) {
        const inB = f.blocks.filter(b => B.has(b));
        if (inB.length === 1) {
          const bv = st.blocks[inB[0]].v;
          const lf = FACES.find(q => fkey(q.map(i => bv[i])) === fk);
          bf.push({ key: fk, loop: lf.map(i => bv[i]), bid: inB[0], outside: f.blocks.length > 1 });
        }
      }
      const ex = new Set(excl || []);
      for (const e of ex) if (!bf.some(f => f.key === e)) throw new Error('排除面必须是所选块组的外表面');
      const active = bf.filter(f => !ex.has(f.key)), exF = bf.filter(f => ex.has(f.key));
      if (!active.length) throw new Error('不能把所有面都排除');
      for (const f of exF) if (f.outside) throw new Error('排除面与未选中的块共用；请把相邻块一起选中');
      const VA = new Set(), activeEdges = new Set();
      for (const f of active) for (let i = 0; i < 4; i++) { VA.add(f.loop[i]); activeEdges.add(ekey(f.loop[i], f.loop[(i + 1) % 4])); }
      // inner-vertex placement follows Magix3D (CommandSplitBlocksWithOgrid::createVertices):
      // the shrink centre depends on how many "internal" faces (shared inside the selection, or excluded) meet at the vertex
      const vInt = new Map(), vExt = new Map(), vOpp = new Map(), vBl = new Map();
      const push = (mp, k, x) => { if (!mp.has(k)) mp.set(k, []); mp.get(k).push(x); };
      for (const [fk, f] of D.faces) {
        const nb = f.blocks.filter(b => B.has(b)).length;
        if (!nb) continue;
        const isExt = nb === 1 && !ex.has(fk);
        for (const v of f.loop) push(isExt ? vExt : vInt, v, { key: fk, loop: f.loop, blocks: f.blocks, excl: ex.has(fk) });
      }
      for (const b of B) for (const v of st.blocks[b].v) push(vBl, v, b);
      for (const [ek, e] of D.edges) {
        if (activeEdges.has(ek) || !e.blocks.some(b => B.has(b))) continue;
        const onExcl = e.faces.some(fk => ex.has(fk));
        push(vOpp, e.a, { v: e.b, onExcl }); push(vOpp, e.b, { v: e.a, onExcl });
      }
      const bary = list => V.mean(list.map(v => this.vp(v)));
      const centre = v => {
        const Fi = vInt.get(v) || [], ne = (vExt.get(v) || []).length, exAt = Fi.filter(f => f.excl);
        let opp = vOpp.get(v) || [];
        if (exAt.length) opp = opp.filter(o => o.onExcl);
        const mids = () => V.mean(opp.map(o => V.lerp(this.vp(v), this.vp(o.v), 0.5)));
        if (exAt.length) return (Fi.length >= 3 || (Fi.length === 2 && ne === 1)) && opp.length ? mids() : bary(exAt[0].loop);
        if (!Fi.length) {
          const bs = vBl.get(v);
          if (bs.length > 1) throw new Error('所选的块之间只共用顶点或边而没有公共面，无法做 O 型切分');
          return bary(st.blocks[bs[0]].v);
        }
        if (Fi.length >= 3 || (Fi.length === 2 && ne === 1)) return opp.length ? mids() : bary(Fi.flatMap(f => f.loop));
        if (Fi.length === 1 || B.size === 2) return bary(Fi[0].loop);
        const common = Fi[0].blocks.find(b => B.has(b) && Fi[1].blocks.includes(b));
        return common != null ? bary(st.blocks[common].v) : bary(Fi.flatMap(f => f.loop));
      };
      const centres = new Map();
      for (const v of VA) centres.set(v, centre(v));

      return this.commit('O 型切分', () => {
        const map = new Map();
        for (const v of VA) {
          const ss = new Set();
          for (const f of exF) if (f.loop.includes(v)) ss.add(st.fA[f.key] != null ? st.fA[f.key] : -1);
          const c = centres.get(v);
          let p = V.add(c, V.mul(V.sub(this.vp(v), c), k));
          let a = null;
          if (ss.size === 1 && !ss.has(-1)) { a = { t: 'S', id: [...ss][0] }; p = this.assocProject(a, p); }
          map.set(v, this._addVertex(p, a));
        }
        const m = v => map.has(v) ? map.get(v) : v;
        for (const bid of B) {
          const b = st.blocks[bid], old = b.v.slice();
          for (let d = 0; d < 3; d++) for (const [i, j] of DIRS[d]) {
            const ok = ekey(old[i], old[j]), nk = ekey(m(old[i]), m(old[j]));
            if (ok === nk) continue;
            if (st.eN[ok] != null) st.eN[nk] = st.eN[ok];
            if (st.eLaw[ok]) st.eLaw[nk] = Object.assign({}, st.eLaw[ok], { from: m(st.eLaw[ok].from) });
            if (st.eA[ok] && !activeEdges.has(ok)) st.eA[nk] = Object.assign({}, st.eA[ok]);
          }
          for (const q of FACES) {
            const lp = q.map(i => old[i]), ok = fkey(lp), nk = fkey(lp.map(m));
            if (ok !== nk && st.fA[ok] != null && !active.some(f => f.key === ok)) st.fA[nk] = st.fA[ok];
          }
          b.v = old.map(m);
        }
        const ring = [];
        for (const f of active) {
          ring.push(this._addBlock(f.loop.concat(f.loop.map(m)), st.blocks[f.bid].g));
          for (const v of f.loop) st.eN[ekey(v, m(v))] = nl;
        }
        for (const f of exF) {
          const S = st.fA[f.key];
          if (S == null) continue;
          for (let i = 0; i < 4; i++) {
            const x = f.loop[i], y = f.loop[(i + 1) % 4];
            if (VA.has(x)) st.eA[ekey(x, m(x))] = { t: 'S', id: S };
            if (activeEdges.has(ekey(x, y))) {
              st.fA[fkey([x, y, m(y), m(x)])] = S;
              const ik = ekey(m(x), m(y));
              if (!st.eA[ik]) st.eA[ik] = { t: 'S', id: S };
            }
          }
        }
        return { ring, inner: [...B] };
      });
    }

    // ---------- destruction / fusion ----------
    deleteBlocks(bids) {
      if (!bids.length) throw new Error('请先选择块');
      return this.commit('删除块', () => { for (const b of bids) delete this.st.blocks[b]; });
    }

    _mergePair(keep, drop) {
      const st = this.st;
      if (keep === drop) return;
      const seen = new Set();
      for (const id in st.blocks) {
        const b = st.blocks[id];
        const nv = b.v.map(v => v === drop ? keep : v);
        if (new Set(nv).size !== 8) throw new Error('合并会让块 B' + id + ' 退化（同一块内的顶点），不支持退化块');
        b.v = nv;
        const k = fkey(nv);
        if (seen.has(k)) throw new Error('合并后出现两个完全重合的块');
        seen.add(k);
      }
      const rekey = (mp, isFace) => {
        for (const k of Object.keys(mp)) {
          const ids = parseKey(k);
          if (!ids.includes(drop)) continue;
          const n = ids.map(v => v === drop ? keep : v);
          const nk = isFace ? fkey(n) : ekey(n[0], n[1]);
          if (new Set(n).size === n.length && mp[nk] == null) {
            mp[nk] = mp[k];
            if (!isFace && mp[nk] && mp[nk].from === drop) mp[nk].from = keep;
          }
          delete mp[k];
        }
      };
      rekey(st.eN, false); rekey(st.eLaw, false); rekey(st.eA, false); rekey(st.fA, true);
      if (!st.verts[keep].a && st.verts[drop].a) st.verts[keep].a = st.verts[drop].a;
      delete st.verts[drop];
    }
    mergeVertices(keep, drop) {
      return this.commit('合并顶点', () => this._mergePair(keep, drop));
    }
    mergeCoincident(tol, vids) {
      const ids = (vids && vids.length ? vids : Object.keys(this.st.verts).map(Number)).slice().sort((a, b) => a - b);
      return this.commit('粘合重合顶点', () => {
        let n = 0;
        const alive = new Set(ids);
        for (let i = 0; i < ids.length; i++) {
          if (!alive.has(ids[i])) continue;
          for (let j = i + 1; j < ids.length; j++) {
            if (!alive.has(ids[j])) continue;
            if (V.dist(this.vp(ids[i]), this.vp(ids[j])) <= tol) { this._mergePair(ids[i], ids[j]); alive.delete(ids[j]); n++; }
          }
        }
        if (!n) throw new Error('容差内没有重合的顶点');
        return n;
      });
    }

    // ---------- vertices ----------
    moveVertex(id, p, project) {
      return this.commit('移动顶点', () => {
        const v = this.st.verts[id];
        v.p = project && v.a ? this.assocProject(v.a, p) : p.slice();
      });
    }
    setCoord(vids, axis, val) {
      if (!vids.length) throw new Error('请先选择顶点');
      return this.commit('修改顶点坐标', () => { for (const id of vids) this.st.verts[id].p[axis] = val; });
    }
    alignVertices(vids, v1, v2) {
      const a = this.vp(v1), d = V.sub(this.vp(v2), a), l2 = V.dot(d, d);
      if (!(l2 > 0)) throw new Error('两个参考顶点重合');
      return this.commit('对齐顶点', () => {
        for (const id of vids) {
          if (id === v1 || id === v2) continue;
          const p = this.vp(id);
          this.st.verts[id].p = V.add(a, V.mul(d, V.dot(V.sub(p, a), d) / l2));
        }
      });
    }
    projectVertices(vids) {
      return this.commit('顶点投影到关联几何', () => {
        let n = 0;
        for (const id of (vids && vids.length ? vids : Object.keys(this.st.verts))) {
          const v = this.st.verts[id];
          if (v.a) { v.p = this.assocProject(v.a, v.p); n++; }
        }
        return n;
      });
    }
    transform(vids, fn, label) {
      return this.commit(label || '变换', () => {
        // the geometry does not move with the topology, so the moved entities lose their association
        const st = this.st, moved = new Set((vids && vids.length ? vids : Object.keys(st.verts)).map(Number));
        for (const id of moved) { st.verts[id].p = fn(st.verts[id].p); st.verts[id].a = null; }
        for (const mp of [st.eA, st.fA]) for (const k of Object.keys(mp)) if (parseKey(k).some(v => moved.has(v))) delete mp[k];
        for (const id in st.blocks) st.blocks[id].v = this._orient(st.blocks[id].v);
      });
    }
    blockVerts(bids) {
      const s = new Set();
      for (const b of bids) this.st.blocks[b].v.forEach(v => s.add(v));
      return [...s];
    }

    // ---------- association ----------
    // sel = {verts:[], edges:[], faces:[]}; target = null | {t:'P'|'C'|'S', id}
    associate(sel, target, move) {
      const st = this.st, D = this.derive();
      const verts = sel.verts || [], edges = sel.edges || [], faces = sel.faces || [];
      if (!verts.length && !edges.length && !faces.length) throw new Error('请先选择拓扑顶点、边或面');
      if (target) {
        if (faces.length && target.t !== 'S') throw new Error('拓扑面只能关联到几何面');
        if (edges.length && target.t === 'P') throw new Error('拓扑边只能关联到几何线或几何面');
      }
      return this.commit(target ? '关联几何' : '取消关联', () => {
        const touched = new Set();
        const setV = (id, weak) => {
          const v = st.verts[id];
          if (!target) { if (!weak) v.a = null; return; }
          if (weak && v.a && !(v.a.t === 'S' && target.t === 'C')) return;
          v.a = Object.assign({}, target); touched.add(+id);
        };
        const setE = (k, weak) => {
          if (!target) { if (!weak) delete st.eA[k]; return; }
          if (weak && st.eA[k]) return;
          st.eA[k] = Object.assign({}, target);
          parseKey(k).forEach(v => setV(v, true));
        };
        for (const id of verts) setV(id, false);
        for (const k of edges) setE(k, false);
        for (const k of faces) {
          const f = D.faces.get(k);
          if (!f) continue;
          if (!target) { delete st.fA[k]; continue; }
          st.fA[k] = target.id;
          for (let i = 0; i < 4; i++) setE(ekey(f.loop[i], f.loop[(i + 1) % 4]), true);
        }
        if (move && target) for (const id of touched) st.verts[id].p = this.assocProject(st.verts[id].a, st.verts[id].p);
      });
    }

    _vSurfs(a) {
      const g = this.geom;
      if (!a) return [];
      if (a.t === 'S') return [a.id];
      if (a.t === 'C') return g.curves[a.id].surfs;
      const s = new Set();
      for (const c of g.points[a.id].curves) g.curves[c].surfs.forEach(x => s.add(x));
      return [...s];
    }
    _vCurves(a) {
      if (!a) return [];
      if (a.t === 'C') return [a.id];
      if (a.t === 'P') return this.geom.points[a.id].curves;
      return [];
    }

    // vertices -> nearest geometric entity within tol (points first, then curves, then surfaces)
    autoAssocVertices(vids, tol, move) {
      const g = this.geom;
      return this.commit('顶点自动关联', () => {
        let n = 0;
        for (const id of vids) {
          const v = this.st.verts[id];
          let best = null, bd = tol;
          for (const pt of g.points) { const d = V.dist(pt.p, v.p); if (d <= bd) { bd = d; best = { t: 'P', id: pt.id }; } }
          if (!best) { bd = tol; for (const c of g.curves) { if (c.dead) continue; const d = BH.curveProject(c, v.p).d; if (d <= bd) { bd = d; best = { t: 'C', id: c.id }; } } }
          if (!best) { bd = tol; for (const s of g.surfaces) { if (s.dead) continue; const d = BH.surfClosest(s, v.p).d; if (d <= bd) { bd = d; best = { t: 'S', id: s.id }; } } }
          if (best) { v.a = best; if (move) v.p = this.assocProject(best, v.p); n++; }
        }
        return n;
      });
    }
    // edges -> curve or surface deduced from the associations of their end vertices
    autoAssocEdges(keys) {
      const g = this.geom, st = this.st;
      return this.commit('边自动关联', () => {
        let n = 0;
        for (const k of keys) {
          const [a, b] = parseKey(k), va = st.verts[a], vb = st.verts[b];
          if (!va.a || !vb.a) continue;
          const mid = V.lerp(va.p, vb.p, 0.5);
          const cb = this._vCurves(vb.a), cc = this._vCurves(va.a).filter(c => cb.includes(c));
          let best = null, bd = Infinity;
          for (const c of cc) { const d = BH.curveProject(g.curves[c], mid).d; if (d < bd) { bd = d; best = { t: 'C', id: c }; } }
          if (best && cc.length > 1) {
            const L = V.dist(va.p, vb.p);
            if (bd > 0.5 * L) best = null;
          }
          if (!best) {
            const sb = this._vSurfs(vb.a), sc = this._vSurfs(va.a).filter(s => sb.includes(s));
            bd = Infinity;
            for (const s of sc) { const d = BH.surfClosest(g.surfaces[s], mid).d; if (d < bd) { bd = d; best = { t: 'S', id: s }; } }
          }
          if (best) { st.eA[k] = best; n++; }
        }
        return n;
      });
    }
    // faces -> surface deduced from the associations of their boundary edges
    autoAssocFaces(keys) {
      const g = this.geom, st = this.st, D = this.derive();
      return this.commit('面自动关联', () => {
        let n = 0;
        for (const k of keys) {
          const f = D.faces.get(k);
          if (!f) continue;
          let common = null, ok = true;
          for (let i = 0; i < 4 && ok; i++) {
            const a = st.eA[ekey(f.loop[i], f.loop[(i + 1) % 4])];
            if (!a) { ok = false; break; }
            const ss = a.t === 'S' ? [a.id] : g.curves[a.id].surfs;
            common = common ? common.filter(s => ss.includes(s)) : ss.slice();
          }
          if (!ok || !common || !common.length) continue;
          const c = V.mean(f.loop.map(v => this.vp(v)));
          let best = null, bd = Infinity;
          for (const s of common) { const d = BH.surfClosest(g.surfaces[s], c).d; if (d < bd) { bd = d; best = s; } }
          st.fA[k] = best; n++;
        }
        return n;
      });
    }
    boundary() {
      const D = this.derive(), faces = [], edges = new Set(), verts = new Set();
      for (const [k, f] of D.faces) if (f.blocks.length === 1) {
        faces.push(k);
        for (let i = 0; i < 4; i++) { verts.add(f.loop[i]); edges.add(ekey(f.loop[i], f.loop[(i + 1) % 4])); }
      }
      return { faces, edges: [...edges], verts: [...verts] };
    }
    autoAssociateAll(tol, move) {
      const b = this.boundary();
      const nv = this.autoAssocVertices(b.verts, tol, move);
      const ne = this.autoAssocEdges(b.edges);
      const nf = this.autoAssocFaces(b.faces);
      return { nv, ne, nf };
    }

    // ---------- discretisation ----------
    setEdgeN(keys, n) {
      n = Math.max(1, n | 0);
      const D = this.derive();
      return this.commit('设置段数', () => {
        for (const k of keys) for (const kk of D.classes.get(D.edges.get(k).cls)) this.st.eN[kk] = n;
      });
    }
    setDefaultN(n) { return this.commit('默认段数', () => { this.st.defN = Math.max(1, n | 0); }); }
    setNBySize(size, keys) {
      if (!(size > 0)) throw new Error('尺寸必须大于 0');
      const D = this.derive();
      return this.commit('按尺寸设置段数', () => {
        const roots = keys && keys.length ? new Set(keys.map(k => D.edges.get(k).cls)) : new Set(D.classes.keys());
        for (const r of roots) {
          const ks = D.classes.get(r);
          let L = 0;
          for (const k of ks) L += this.edgeLength(k);
          const n = Math.max(1, Math.round(L / ks.length / size));
          for (const k of ks) this.st.eN[k] = n;
        }
      });
    }
    // law = {type:'uni'|'geo'|'bigeo'|'hyp'|'beta', r, r2, s1, s2, beta}; origin = vertex the law starts from
    setEdgeLaw(keys, law, parallel, origin) {
      const D = this.derive(), st = this.st;
      return this.commit('设置分布律', () => {
        const apply = (k, from) => {
          if (law.type === 'uni') delete st.eLaw[k];
          else st.eLaw[k] = Object.assign({}, law, { from });
        };
        for (const k of keys) {
          const [a, b] = parseKey(k), from = (origin === a || origin === b) ? origin : a;
          apply(k, from);
          if (!parallel) continue;
          // propagate with a consistent direction through the sheet
          const orient = new Map([[k, from]]), queue = [k];
          while (queue.length) {
            const cur = queue.pop(), f = orient.get(cur);
            for (const bid of D.edges.get(cur).blocks) {
              const bv = st.blocks[bid].v;
              for (let d = 0; d < 3; d++) {
                const hitPair = DIRS[d].find(([i, j]) => ekey(bv[i], bv[j]) === cur);
                if (!hitPair) continue;
                const side = bv[hitPair[0]] === f ? 0 : 1;
                for (const pr of DIRS[d]) {
                  const kk = ekey(bv[pr[0]], bv[pr[1]]);
                  if (!orient.has(kk)) { orient.set(kk, bv[pr[side]]); queue.push(kk); apply(kk, bv[pr[side]]); }
                }
              }
            }
          }
        }
      });
    }
    reverseLaw(keys) {
      return this.commit('反转分布方向', () => {
        for (const k of keys) {
          const l = this.st.eLaw[k];
          if (!l) continue;
          const [a, b] = parseKey(k);
          l.from = l.from === a ? b : a;
        }
      });
    }
    setGroup(bids, name) {
      return this.commit('设置分组', () => { for (const b of bids) this.st.blocks[b].g = name; });
    }

    // Magix3D joinSurfaces / joinCurves: several geometric entities become one composite entity, and what was
    // associated with a source follows to the composite. Like an import, the geometry change itself is not undoable;
    // it is kept in `joins` so that a saved session can redo it.
    joinGeometry(t, ids) {
      const g = t === 'S' ? BH.joinSurfaces(this.geom, ids) : BH.joinCurves(this.geom, ids), st = this.st;
      this.joins.push({ t, ids: ids.slice() });
      this.commit(t === 'S' ? '合并几何面' : '合并几何线', () => {
        const dead = new Set(ids), hit = a => a && a.t === t && dead.has(a.id);
        for (const id in st.verts) if (hit(st.verts[id].a)) st.verts[id].a.id = g.id;
        for (const k in st.eA) if (hit(st.eA[k])) st.eA[k].id = g.id;
        if (t === 'S') for (const k in st.fA) if (dead.has(st.fA[k])) st.fA[k] = g.id;
      });
      return g.id;
    }

    clearGeometry() {
      this.geom = BH.emptyGeometry(); this.sources = []; this.joins = [];
      for (const id in this.st.verts) this.st.verts[id].a = null;
      this.st.eA = {}; this.st.fA = {};
      this.undoStack = []; this.redoStack = []; this.mesh = null;
    }

    // ---------- session ----------
    toJSON() { return { format: 'blockhex-1', st: this.st, sources: this.sources, joins: this.joins }; }
    loadState(st) { this.st = st; this._d = null; this.mesh = null; this.undoStack = []; this.redoStack = []; }
  }

  BH.Model = Model;
})(typeof window !== 'undefined' ? window : globalThis);
