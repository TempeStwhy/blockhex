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
  // block-local 4-vertex loop -> loop without the repeated vertices of a degenerate block
  const loopOf = l4 => l4.filter((v, i) => v !== l4[(i + 3) % 4]);
  const fkey4 = l4 => fkey(loopOf(l4));
  BH.ekey = ekey; BH.fkey = fkey; BH.parseKey = parseKey;
  BH.EDGE_SHAPES = { chord: '弦投影', smooth: '沿面光顺', section: '平面交线', ortho: '壁面正交' };

  function emptyState() {
    return { verts: {}, blocks: {}, eN: {}, eLaw: {}, eA: {}, fA: {}, nv: 1, nb: 1, defN: 10, f2: {}, fe: {}, nf: 1, grp: {}, chain: {}, tile: {}, eShape: {}, eNrm: {}, eOrt: {} };
  }
  BH.emptyState = emptyState;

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
    // the same for an operation written as a generator (BH.drain or the slicing runner of the script API runs it)
    *commitMeshSteps(gen) {
      const entry = { st: JSON.stringify(this.st), mesh: this.mesh };
      try {
        const r = yield* gen;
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

    normalize() {
      const st = this.st;
      let D = this.derive();
      // chains and tiles whose owner is gone
      let stale = false;
      for (const k in st.tile || {}) if (!D.lF.has(k)) { delete st.tile[k]; stale = true; }
      if (stale) { this._d = null; D = this.derive(); stale = false; }
      for (const k in st.chain || {}) if (!D.lE.has(k)) { delete st.chain[k]; stale = true; }
      if (stale) { this._d = null; D = this.derive(); }
      for (const id in st.verts) if (!D.used.has(+id) && !st.verts[id].free) delete st.verts[id];
      for (const m of [st.eN, st.eLaw, st.eA, st.eShape || {}, st.eNrm || {}, st.eOrt || {}]) for (const k in m) if (!D.edges.has(k)) delete m[k];
      for (const k in st.fA) if (!D.faces.has(k)) delete st.fA[k];
      for (const n in st.grp || {}) {
        const g = st.grp[n];
        g.v = g.v.filter(id => st.verts[id]); g.e = g.e.filter(k => D.edges.has(k)); g.f = g.f.filter(k => D.faces.has(k));
        if (!g.v.length && !g.e.length && !g.f.length) delete st.grp[n];
      }
      // with composite edges the counts are tied by sums: make them all explicit so that the default cannot break them
      if (Object.keys(st.chain || {}).length) for (const k of D.edges.keys()) if (st.eN[k] == null) st.eN[k] = st.defN;
      for (const [, keys] of D.classes) {
        let n = null;
        for (const k of keys) if (st.eN[k] != null) { n = st.eN[k]; break; }
        if (n != null) for (const k of keys) st.eN[k] = n;
      }
    }

    // number of segments of an edge; for a composite edge the sum over its chain
    N(key) {
      const c = this.st.chain && this.st.chain[key];
      if (c) { const [a, b] = parseKey(key); return this.segKeys(a, b).reduce((s, k) => s + this.N(k), 0); }
      const n = this.st.eN[key];
      return n != null ? n : this.st.defN;
    }
    vp(id) { return this.st.verts[id].p; }
    isDegenerate(bid) { return new Set(this.st.blocks[bid].v).size < 8; }
    // number of segments of a block along its 3 directions (a collapsed edge takes the count of its parallel edges)
    blockN(bid) {
      const v = this.st.blocks[bid].v;
      return DIRS.map(prs => { const p = prs.find(([i, j]) => v[i] !== v[j]); return p ? this.N(ekey(v[p[0]], v[p[1]])) : 1; });
    }

    // ---------- geometry helpers ----------
    assocProject(a, p) {
      if (!a) return p;
      if (a.t === 'P') return this.geom.points[a.id].p.slice();
      if (a.t === 'C') return BH.curveProject(this.geom.curves[a.id], p).p;
      return BH.surfProject(this.geom.surfaces[a.id], p);
    }

    // points of an edge at parameters ts (0 = pa, 1 = pb), following its association
    // approx = true: free-form geometry is followed on its tessellation only (display, picking, lengths)
    // shape, for an edge associated with a surface (see the edge shapes below):
    //   null          the chord projected on the surface (Magix3D, the default)
    //   { ta, tb }    'smooth': unit end directions, both pointing the pa -> pb way; one of them may be null (free end)
    //   { n }         'section': the plane through the two ends that contains the direction n
    // A shape that cannot be computed throws: it is never replaced by another one.
    edgeShape(pa, pb, a, ts, approx, shape) {
      const geom = this.geom;
      if (a && a.t === 'C') {
        const c = geom.curves[a.id];
        const A = BH.curveProject(c, pa), B = BH.curveProject(c, pb);
        let d = B.s - A.s;
        if (c.closed) { if (d > 0.5) d -= 1; else if (d <= -0.5) d += 1; }
        const oa = V.sub(pa, A.p), ob = V.sub(pb, B.p);
        return ts.map(t => V.add(BH.curveEval(c, A.s + t * d, approx), V.lerp(oa, ob, t)));
      }
      if (a && a.t === 'S') {
        const s = geom.surfaces[a.id];
        const qa = BH.surfProject(s, pa, approx), qb = BH.surfProject(s, pb, approx);
        const oa = V.sub(pa, qa), ob = V.sub(pb, qb);
        // the line on the tessellation; it only measures the arc length
        let poly;
        if (shape && shape.n) poly = this._section(s, pa, pb, shape.n);
        else {
          // a shaped edge is always sampled the same way, whatever is asked of it: whether its guide can be laid on
          // the surface must not depend on how many points the caller wants (set time, drawing and mesh agree)
          const m = shape ? 256 : Math.max(40, 4 * ts.length), base = shape ? this._hermite(pa, pb, shape) : t => V.lerp(pa, pb, t);
          poly = [];
          for (let i = 0; i <= m; i++) poly.push(BH.surfProject(s, base(i / m), true));
          if (shape) {
            // the guide has to stay close enough to the surface for its projection to be one continuous line
            let len = 0;
            for (let i = 1; i <= m; i++) len += V.dist(poly[i - 1], poly[i]);
            for (let i = 1; i <= m; i++) if (V.dist(poly[i - 1], poly[i]) > 2.5 * len / m) throw new Error('引导线离几何面太远，投到面上不是一条连续的线（两端之间转得太多，或者顶点不在这个面上）');
          }
        }
        const m = poly.length - 1, cum = [0];
        for (let i = 1; i <= m; i++) cum.push(cum[i - 1] + V.dist(poly[i - 1], poly[i]));
        const L = cum[m];
        return ts.map(t => {
          if (!(L > 0)) return V.lerp(pa, pb, t);
          const target = t * L;
          let lo = 0, hi = m;
          while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= target) lo = mid; else hi = mid; }
          const seg = cum[hi] - cum[lo];
          const q = BH.surfProject(s, V.lerp(poly[lo], poly[hi], seg > 0 ? (target - cum[lo]) / seg : 0), approx);
          return V.add(q, V.lerp(oa, ob, t));
        });
      }
      return ts.map(t => V.lerp(pa, pb, t));
    }

    // strict: throws when the shape of the edge cannot be computed (see edgeDraw for drawing)
    edgePolyline(key, nseg) {
      const [a, b] = parseKey(key), ts = [], st = this.st;
      const n = st.eA[key] || (st.eShape && st.eShape[key]) ? (nseg || 24) : 1;
      for (let i = 0; i <= n; i++) ts.push(i / n);
      return this.edgePoints(a, b, ts, true);
    }
    // for drawing only: an edge whose shape cannot be computed is drawn straight and the reason is returned in err
    edgeDraw(key, nseg) {
      try { return { pl: this.edgePolyline(key, nseg), err: null }; } catch (e) { const [a, b] = parseKey(key); return { pl: [this.vp(a).slice(), this.vp(b).slice()], err: e.message }; }
    }

    // ---------- edge shapes (BlockHex addition; Magix3D only has the projected chord) ----------
    // st.eShape[edge] = 'smooth' | 'section'; no entry = the projected chord. The shapes apply to an edge associated with a
    // surface; an edge with no association that is given a shape follows the surface edge of the same shape on the
    // opposite side of one of its quadrangular faces (_link). Each shape is computed by its own method only: when that
    // is not possible the edge is in error (the mesh is refused, the edge is drawn straight and reported), no other
    // method is tried in its place.

    // 'smooth': cubic guide, Hermite curve through pa and pb with the end directions of tan
    _hermite(pa, pb, tan) {
      const d = V.sub(pb, pa), L = V.len(d), ta = tan.ta, tb = tan.tb;
      if (!ta && !tb) throw new Error('两端都没有同一条线上的邻边，定不出端点方向');
      // a circular arc is reproduced when the end tangents have the length chord / cos^2(turn / 4)
      const turn = ta && tb ? Math.acos(Math.max(-1, Math.min(1, V.dot(ta, tb)))) : 0;
      const k = L / Math.pow(Math.cos(Math.min(turn, 2.6) / 4), 2);
      let Ta = ta ? V.mul(ta, k) : null, Tb = tb ? V.mul(tb, k) : null;
      // one free end: the end condition of a parabola
      if (!Ta) Ta = V.sub(V.mul(d, 1.5), V.mul(Tb, 0.5));
      if (!Tb) Tb = V.sub(V.mul(d, 1.5), V.mul(Ta, 0.5));
      return t => {
        const t2 = t * t, t3 = t2 * t, h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
        return [0, 1, 2].map(q => h00 * pa[q] + h10 * Ta[q] + h01 * pb[q] + h11 * Tb[q]);
      };
    }
    // the edge that continues `key` through its end v: it shares no face with it (among several, the straightest)
    _through(key, v) {
      const D = this.derive(), st = this.st;
      if (!D.vE) { D.vE = new Map(); for (const [k, e] of D.edges) for (const x of [e.a, e.b]) { if (!D.vE.has(x)) D.vE.set(x, []); D.vE.get(x).push(k); } }
      const e = D.edges.get(key), u = e.a === v ? e.b : e.a, dir = V.norm(V.sub(this.vp(u), this.vp(v)));
      let best = null, bc = 0.5;                                    // the turn at the vertex stays below 120 degrees
      for (const k of D.vE.get(v) || []) {
        if (k === key || !st.eA[k]) continue;
        const o = D.edges.get(k);
        if (o.faces.some(f => e.faces.includes(f))) continue;
        const w = o.a === v ? o.b : o.a, c = V.dot(dir, V.norm(V.sub(this.vp(w), this.vp(v))));
        if (c < bc) { bc = c; best = { key: k, w }; }
      }
      return best;
    }
    // end directions of a 'smooth' edge associated with a surface, both pointing from its first vertex to its second
    // one; null for any other edge. At an end the direction comes from the edge that continues it there:
    //   that edge is smooth too  -> the two share the direction given by the 3 vertices (weights for unequal lengths)
    //   otherwise                -> the direction in which that edge arrives, so the line has no kink at the vertex
    // and it is laid in the surface. No continuing edge: the end is free.
    edgeTangents(key) {
      const st = this.st, a = st.eA[key];
      if (!st.eShape || st.eShape[key] !== 'smooth' || !a || a.t !== 'S') return null;
      const D = this.derive();
      if (!D.tan) D.tan = new Map();
      if (D.tan.has(key)) return D.tan.get(key);
      const s = this.geom.surfaces[a.id], [x, y] = parseKey(key), L = V.dist(this.vp(x), this.vp(y));
      const end = (v, u) => {
        const c = this._through(key, v);
        if (!c || !(L > 0)) return null;
        const pv = this.vp(v), pu = this.vp(u), pw = this.vp(c.w);
        let t;
        if (st.eShape[c.key] === 'smooth' && st.eA[c.key].t === 'S') {
          const d1 = V.sub(pv, pw), d2 = V.sub(pu, pv), l1 = V.len(d1), l2 = V.len(d2);
          if (!(l1 > 0)) return null;
          t = V.add(V.mul(d1, l2 / l1), V.mul(d2, l1 / l2));
        } else {
          t = V.sub(pv, this.edgePoints(v, c.w, [0.04], true)[0]);
        }
        if (!(V.len(t) > 0)) return null;
        t = V.norm(t);
        // laid in the surface: one-sided difference of projections, towards the inside of the edge (the surface may end at the vertex)
        const h = 0.01 * L, q0 = BH.surfProject(s, pv, true), q1 = BH.surfProject(s, V.add(pv, V.mul(t, h)), true), q2 = BH.surfProject(s, V.add(pv, V.mul(t, 2 * h)), true), r = V.sub(V.mul(V.sub(q1, q0), 4), V.sub(q2, q0));
        if (V.len(r) > 1e-9 * L) t = V.norm(r);
        return V.dot(t, V.sub(pu, pv)) > 0 ? t : null;
      };
      const ta = end(x, y), tbRev = end(y, x);
      const r = { ta, tb: tbRev ? V.mul(tbRev, -1) : null };
      D.tan.set(key, r);
      return r;
    }

    // 'section': direction that, with the two ends, defines the cutting plane of the edge: the one given with the
    // shape (st.eNrm), else the normal of the surface at the point nearest to the middle of the chord
    _sectionDir(key) {
      const st = this.st, [x, y] = parseKey(key);
      if (st.eNrm && st.eNrm[key]) return st.eNrm[key];
      const s = this.geom.surfaces[st.eA[key].id], c = BH.surfClosest(s, V.lerp(this.vp(x), this.vp(y), 0.5)), t = s.tri, o = c.t * 9;
      if (c.t < 0) throw new Error('几何面没有三角片，取不到法向');
      const n = V.cross([t[o + 3] - t[o], t[o + 4] - t[o + 1], t[o + 5] - t[o + 2]], [t[o + 6] - t[o], t[o + 7] - t[o + 1], t[o + 8] - t[o + 2]]);
      if (!(V.len(n) > 0)) throw new Error('弦中点处的几何面法向取不到（退化三角片）');
      return V.norm(n);
    }
    // 'section': the line in which the plane through pa and pb containing the direction n cuts the surface, from pa to
    // pb, as a polyline on the tessellation. Of the two ways round a closed cut the shorter one is taken.
    _section(s, pa, pb, n) {
      const A = BH.surfProject(s, pa, true), B = BH.surfProject(s, pb, true), d = V.sub(B, A), L = V.len(d);
      let N = V.cross(d, n);
      if (!(L > 0) || !(V.len(N) > 1e-6 * L * V.len(n))) throw new Error('给定的方向和两端连线平行，定不出平面');
      N = V.norm(N);
      if (!s._sec) s._sec = new Map();
      const ck = [A, B, N].map(p => p.map(x => x.toPrecision(12)).join()).join(';');
      if (s._sec.has(ck)) return s._sec.get(ck);
      const t = s.tri, tol = 1e-6 * (V.dist(s.bbox[0], s.bbox[1]) || 1), P = [], cells = new Map(), adj = [];
      // crossing points of the plane with the sides of the triangles; points nearer than tol are one (the tessellations
      // of two faces of a composite surface meet along their common edge within the tolerance of the model)
      const node = p => {
        const c = p.map(x => Math.floor(x / tol));
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
          const l = cells.get((c[0] + i) + ',' + (c[1] + j) + ',' + (c[2] + k));
          if (l) for (const q of l) if (V.dist(P[q], p) <= tol) return q;
        }
        const id = P.push(p) - 1, key = c.join();
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(id); adj.push([]);
        return id;
      };
      const segs = [];
      // a vertex within tol of the plane is on it: the cut then passes through that vertex, and a side with both
      // ends on the plane is part of the cut (a plane that touches the surface along its border)
      const seen = new Set();
      const link = (p, q) => {
        const a = node(p), b = node(q), sk = a < b ? a + '_' + b : b + '_' + a;
        if (a === b || seen.has(sk)) return;                       // a side in the plane comes from both its triangles
        seen.add(sk);
        const l = V.dist(P[a], P[b]);
        adj[a].push([b, l]); adj[b].push([a, l]); segs.push([a, b]);
      };
      for (let o = 0; o < t.length; o += 9) {
        const v = [[t[o], t[o + 1], t[o + 2]], [t[o + 3], t[o + 4], t[o + 5]], [t[o + 6], t[o + 7], t[o + 8]]], h = v.map(p => V.dot(V.sub(p, A), N));
        const sg = h.map(x => x > tol ? 1 : x < -tol ? -1 : 0), zero = [0, 1, 2].filter(i => sg[i] === 0);
        if (zero.length >= 2) { for (let i = 0; i < zero.length; i++) for (let k = i + 1; k < zero.length; k++) link(v[zero[i]], v[zero[k]]); continue; }
        const cut = zero.map(i => v[i]);
        for (let i = 0; i < 3; i++) {
          const k = (i + 1) % 3;
          if (sg[i] * sg[k] >= 0) continue;
          // same point from both triangles of a side: always interpolate from the same end
          const sw = v[i][0] > v[k][0] || (v[i][0] === v[k][0] && (v[i][1] > v[k][1] || (v[i][1] === v[k][1] && v[i][2] > v[k][2])));
          const p0 = sw ? v[k] : v[i], p1 = sw ? v[i] : v[k], h0 = sw ? h[k] : h[i], h1 = sw ? h[i] : h[k];
          cut.push(V.lerp(p0, p1, h0 / (h0 - h1)));
        }
        if (cut.length === 2) link(cut[0], cut[1]);
      }
      if (!segs.length) throw new Error('平面和几何面没有交线');
      // the ends: each lies on the cut, on the segment nearest to it
      const onCut = (p, name) => {
        let best = -1, bd = Infinity, bq = null;
        for (let i = 0; i < segs.length; i++) {
          const a = P[segs[i][0]], e = V.sub(P[segs[i][1]], a), l2 = V.dot(e, e), u = l2 > 0 ? Math.max(0, Math.min(1, V.dot(V.sub(p, a), e) / l2)) : 0, q = V.add(a, V.mul(e, u)), dd = V.dist(p, q);
          if (dd < bd) { bd = dd; best = i; bq = q; }
        }
        if (bd > Math.max(100 * tol, 1e-3 * L)) throw new Error(name + '端不在平面和几何面的交线上（离交线 ' + bd.toPrecision(3) + '）');
        const id = P.push(bq) - 1;
        adj.push([]);
        for (const e of segs[best]) { const l = V.dist(P[e], bq); adj[id].push([e, l]); adj[e].push([id, l]); }
        return { id, seg: best };
      };
      const sa = onCut(A, '起'), sb = onCut(B, '末');
      if (sa.seg === sb.seg) { const l = V.dist(P[sa.id], P[sb.id]); adj[sa.id].push([sb.id, l]); adj[sb.id].push([sa.id, l]); }
      // shortest way along the cut (binary heap)
      const dist = new Float64Array(P.length).fill(Infinity), prev = new Int32Array(P.length).fill(-1), heap = [[0, sa.id]];
      dist[sa.id] = 0;
      const up = i => { while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const down = i => { for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } };
      while (heap.length) {
        const top = heap[0], last = heap.pop();
        if (heap.length) { heap[0] = last; down(0); }
        const [du, u] = top;
        if (du > dist[u]) continue;
        if (u === sb.id) break;
        for (const [w, l] of adj[u]) if (du + l < dist[w]) { dist[w] = du + l; prev[w] = u; heap.push([du + l, w]); up(heap.length - 1); }
      }
      if (!(dist[sb.id] < Infinity)) throw new Error('两端之间没有连通的交线（平面把几何面切成了不相连的几段）');
      const path = [];
      for (let u = sb.id; u >= 0; u = prev[u]) path.push(P[u]);
      path.reverse();
      const poly = path.filter((p, i) => !i || V.dist(p, path[i - 1]) > 0);
      if (s._sec.size > 400) s._sec.clear();
      s._sec.set(ck, poly);
      return poly;
    }

    // points of the edge between vertices x and y at parameters ts (0 = x), whatever the order of x and y
    edgePoints(x, y, ts, approx) {
      const st = this.st, k = ekey(x, y), mode = st.eShape && st.eShape[k], px = this.vp(x), py = this.vp(y), a = st.eA[k];
      if (!mode) return this.edgeShape(px, py, a, ts, approx);
      try {
        if (mode === 'ortho') return this._ortho(x, y, k, a, ts, approx);
        if (!a) {
          // linked shape: the bulge of the reference edge over its chord, turned and scaled from that chord onto this one
          const ref = this._link(x, y);
          if (!ref) throw new Error('这条边没有关联几何面，同一个四边形面的对边也不是同一种形状的曲面边，没有可以跟随的形状');
          const P = this.vp(ref[0]), Q = this.vp(ref[1]), W = this.edgePoints(ref[0], ref[1], ts, approx);
          const u = V.sub(Q, P), v = V.sub(py, px), lu = V.len(u), lv = V.len(v);
          if (!(lu > 0 && lv > 0)) throw new Error('这条边或它跟随的对边长度为 0');
          const sc = lv / lu, ax = V.cross(u, v), sn = V.len(ax) / (lu * lv), cs = V.dot(u, v) / (lu * lv), kx = sn > 1e-12 ? V.norm(ax) : null;
          return ts.map((t, i) => {
            let d = V.sub(W[i], V.lerp(P, Q, t));
            if (kx) d = V.add(V.add(V.mul(d, cs), V.mul(V.cross(kx, d), sn)), V.mul(kx, V.dot(kx, d) * (1 - cs)));
            return V.add(V.lerp(px, py, t), V.mul(d, sc));
          });
        }
        if (a.t !== 'S') throw new Error('形状只对关联到几何面的边有效，这条边关联的是几何' + (a.t === 'C' ? '线' : '点'));
        if (mode === 'section') return this.edgeShape(px, py, a, ts, approx, { n: this._sectionDir(k) });
        if (mode !== 'smooth') throw new Error('不认识的形状 ' + mode);
        const tan = this.edgeTangents(k);
        return this.edgeShape(px, py, a, ts, approx, x < y ? tan : { ta: tan.tb ? V.mul(tan.tb, -1) : null, tb: tan.ta ? V.mul(tan.ta, -1) : null });
      } catch (e) {
        if (e.bhEdge) throw e;
        const err = new Error('边 E' + Math.min(x, y) + '-' + Math.max(x, y) + ' 的形状（' + (BH.EDGE_SHAPES[mode] || mode) + '）算不出来：' + e.message);
        err.bhEdge = k;
        throw err;
      }
    }
    // 'ortho' (Magix3D: discretisation orthogonale a la paroi, CoEdge::getPoints + courbeDiscretisation): the edge leaves
    // its vertex `from` along the wall normal, straight over the length `depth` (Magix3D counts that part in layers; a
    // shape here does not depend on the discretisation, so it is a length), then joins the other end with the Bezier
    // curve of Magix3D: control points p1 (end of the straight part), p2 = p1 + (p0 + n * chord - p1) / 3, p3 (other end).
    // For an edge with no association, or associated with a surface (the points are then put back on it, as Magix3D does).
    // The normal is the one given with the shape, else the normal of the surface the vertex `from` is associated with.
    _ortho(x, y, k, a, ts, approx) {
      const st = this.st, o = st.eOrt && st.eOrt[k];
      if (!o || (o.from !== x && o.from !== y)) throw new Error('没有记录它从哪个顶点出发');
      if (a && a.t !== 'S') throw new Error('壁面正交只用于没有关联或关联到几何面的边，这条边关联的是几何' + (a.t === 'C' ? '线' : '点'));
      const p0 = this.vp(o.from), pN = this.vp(o.from === x ? y : x), L = V.dist(p0, pN);
      let n = o.n;
      if (!n) {
        const va = st.verts[o.from].a;
        if (!va || va.t !== 'S') throw new Error('起点 N' + o.from + ' 没有关联到几何面，取不到壁面法向（请用 normal 给出方向）');
        const s = this.geom.surfaces[va.id], c = BH.surfClosest(s, p0), t = s.tri, q = c.t * 9;
        if (c.t < 0) throw new Error('几何面没有三角片，取不到法向');
        n = V.cross([t[q + 3] - t[q], t[q + 4] - t[q + 1], t[q + 5] - t[q + 2]], [t[q + 6] - t[q], t[q + 7] - t[q + 1], t[q + 8] - t[q + 2]]);
        if (!(V.len(n) > 0)) throw new Error('起点处的几何面法向取不到（退化三角片）');
        n = V.norm(n);
      }
      if (V.dot(n, V.sub(pN, p0)) < 0) n = V.mul(n, -1);
      if (!(o.depth < L)) throw new Error('正交段长度 ' + o.depth + ' 不小于两端的距离 ' + (+L.toPrecision(4)));
      const p1 = V.add(p0, V.mul(n, o.depth)), p2 = V.add(p1, V.mul(n, (L - o.depth) / 3)), M = 128, poly = [p0, p1], cum = [0, o.depth];
      for (let i = 1; i <= M; i++) {
        const t = i / M, w = 1 - t;
        poly.push([0, 1, 2].map(q => w * w * p1[q] + 2 * w * t * p2[q] + t * t * pN[q]));
        cum.push(cum[i] + V.dist(poly[i], poly[i + 1]));
      }
      const m = poly.length - 1, tot = cum[m], s = a ? this.geom.surfaces[a.id] : null;
      return ts.map(t0 => {
        const target = (o.from === x ? t0 : 1 - t0) * tot;
        let lo = 0, hi = m;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= target) lo = mid; else hi = mid; }
        const p = V.lerp(poly[lo], poly[hi], (target - cum[lo]) / (cum[hi] - cum[lo]));
        return s ? BH.surfProject(s, p, approx) : p;
      });
    }
    // an edge with a shape but no association follows the surface edge of the same shape on the opposite side of one
    // of its quadrangular faces (the inner edges of an O-grid follow the wall): returns that edge as
    // [vertex facing x, vertex facing y], null when there is none
    _link(x, y) {
      const st = this.st, k = ekey(x, y), mode = st.eShape && st.eShape[k];
      if (!mode || st.eA[k]) return null;
      const D = this.derive();
      if (!D.link) D.link = new Map();
      if (!D.link.has(k)) {
        let r = null;
        const a = Math.min(x, y), b = Math.max(x, y);
        for (const fk of D.edges.get(k).faces) {
          const loop = D.faces.get(fk).loop, i = loop.indexOf(a);
          if (loop.length !== 4 || i < 0) continue;
          const nb = loop[(i + 1) % 4] === b, P = loop[(i + (nb ? 3 : 1)) % 4], Q = loop[(i + 2) % 4];
          if (loop[(i + (nb ? 1 : 3)) % 4] !== b) continue;
          const ok = ekey(P, Q);
          if (st.eShape[ok] === mode && st.eA[ok] && st.eA[ok].t === 'S') { r = [P, Q]; break; }
        }
        D.link.set(k, r);
      }
      const r = D.link.get(k);
      return r && (x < y ? r : [r[1], r[0]]);
    }
    // mode: 'chord' (Magix3D, the default) | 'smooth' | 'section' | 'ortho' (opts.from, opts.depth, opts.normal: see _ortho). opts.parallel: also the topologically parallel edges
    // (same sheet), which is how the inner edges of an O-grid get to follow the wall; opts.normal: for 'section', the
    // direction that defines the cutting plane with the two ends (default: the surface normal at the middle of the chord).
    // An edge named in keys that cannot take the shape, or whose shape cannot be computed, refuses the whole command.
    // Edges that only come in through `parallel` and that the shape does not apply to (no surface, nothing to follow)
    // are left as they are and returned in `skipped`. The shape of an edge also depends on its neighbours (the edge that
    // continues a smooth edge gives its end direction, a follower copies its reference edge), so the command is also
    // refused when it would leave any other shaped edge of the model impossible to compute.
    _shapeErrors() {
      const st = this.st, D = this.derive(), bad = new Map();
      for (const k in st.eShape || {}) {
        if (!D.edges.has(k)) continue;
        try { this.edgePolyline(k, 8); } catch (e) { bad.set(k, e.message); }
      }
      return bad;
    }
    setEdgeShape(keys, mode, opts) {
      opts = opts || {};
      if (!BH.EDGE_SHAPES[mode]) throw new Error('边的形状只能是 chord（弦投影）、smooth（沿面光顺）、section（平面交线）或 ortho（壁面正交）');
      const nrm = opts.normal;
      if (nrm != null && ((mode !== 'section' && mode !== 'ortho') || !Array.isArray(nrm) || nrm.length !== 3 || !nrm.every(Number.isFinite) || !(V.len(nrm) > 0))) throw new Error('normal 只用于 section 和 ortho，要写成非零向量 [x,y,z]');
      const D = this.derive(), given = new Set(keys), st = this.st, name = k => 'E' + k.replace('_', '-');
      const all = opts.parallel ? [...new Set(keys.flatMap(k => D.classes.get(D.edges.get(k).cls)))] : [...given];
      const skipped = [], before = this._shapeErrors(), touched = new Set(all);
      let n = 0;
      // everything that has a shape must be computable as it stands: the edges of this command, and the edges whose
      // shape this command changes through theirs (those that were already in error before it are not held against it)
      const check = () => {
        this._d = null;
        for (const [k, why] of this._shapeErrors()) {
          if (touched.has(k)) throw new Error(why);
          if (!before.has(k)) throw new Error('这样设置以后别的边就算不出来了：' + why);
        }
      };
      if (mode === 'ortho') {
        if (opts.parallel) throw new Error('壁面正交要逐条边指定起点，不能连同平行边一起设');
        if (!(opts.depth > 0)) throw new Error('壁面正交要给出正交段的长度 depth（> 0）');
        const from = Array.isArray(opts.from) ? opts.from : keys.map(() => opts.from);
        keys.forEach((k, i) => { if (!parseKey(k).includes(from[i])) throw new Error('边 ' + name(k) + ' 要用 from 指定从哪一端（贴壁的那个顶点）出发'); });
        this.commit('设置边形状', () => {
          if (!st.eShape) st.eShape = {};
          if (!st.eNrm) st.eNrm = {};
          if (!st.eOrt) st.eOrt = {};
          keys.forEach((k, i) => {
            const a = st.eA[k];
            if (a && a.t !== 'S') throw new Error('边 ' + name(k) + ' 不能设成壁面正交：它关联的是几何' + (a.t === 'C' ? '线' : '点'));
            st.eShape[k] = 'ortho'; delete st.eNrm[k];
            st.eOrt[k] = { from: from[i], depth: opts.depth, n: nrm ? V.norm(nrm) : null };
            n++;
          });
          check();
        });
        return { set: n, skipped };
      }
      this.commit('设置边形状', () => {
        if (!st.eShape) st.eShape = {};
        if (!st.eNrm) st.eNrm = {};
        if (!st.eOrt) st.eOrt = {};
        for (const k of all) delete st.eOrt[k];
        if (mode === 'chord') { for (const k of all) { if (st.eShape[k]) n++; delete st.eShape[k]; delete st.eNrm[k]; } check(); return; }
        const refuse = (k, why) => { if (given.has(k)) throw new Error('边 ' + name(k) + ' 不能设成' + BH.EDGE_SHAPES[mode] + '：' + why); skipped.push(k); };
        // the surface edges first, the edges that follow them after
        const rest = [];
        for (const k of all) {
          const a = st.eA[k];
          if (a && a.t === 'S') { st.eShape[k] = mode; if (nrm) st.eNrm[k] = V.norm(nrm); else delete st.eNrm[k]; n++; } else rest.push(k);
        }
        this._d = null;
        for (const k of rest) {
          const a = st.eA[k], [x, y] = parseKey(k);
          if (a) { refuse(k, '它关联的是几何' + (a.t === 'C' ? '线' : '点') + '，形状只对关联到几何面的边有效'); continue; }
          const old = st.eShape[k] === 'ortho' ? null : st.eShape[k];
          st.eShape[k] = mode; delete st.eNrm[k];
          if (this._link(x, y)) { n++; continue; }
          if (old) st.eShape[k] = old; else delete st.eShape[k];
          this.derive().link.delete(k);
          refuse(k, '它没有关联几何面，同一个四边形面的对边也不是' + BH.EDGE_SHAPES[mode] + '的曲面边');
        }
        check();
      });
      return { set: n, skipped };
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
    createBlockPts(P, group) {
      return this.commit('创建块', () => this._addBlock(P.map(p => this._addVertex(p)), group));
    }
    // Magix3D newStructuredTopoOnGeometry: block on a box-like solid, vertices on its 8 points, edges on its
    // curves, faces on its surfaces
    createStructuredOnSolid(sid) {
      const g = this.geom, s = g.solids[sid];
      if (!s) throw new Error('没有这个几何体');
      if (s.points.length !== 8 || s.curves.length !== 12 || s.surfs.length !== 6) throw new Error('几何体 V' + sid + ' 不是 8 点 12 线 6 面的六面体形状，不能建带关联的结构块');
      return this.commit('在几何体上建结构块', () => {
        const st = this.st, c = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], left = s.points.slice();
        const v = c.map(q => {
          const p = [0, 1, 2].map(k => s.bbox[q[k]][k]);
          left.sort((x, y) => V.dist(g.points[x].p, p) - V.dist(g.points[y].p, p));
          const pid = left.shift();
          return this._addVertex(g.points[pid].p, { t: 'P', id: pid });
        });
        const bid = this._addBlock(v, 'V' + sid), bv = st.blocks[bid].v, pt = x => st.verts[x].a.id;
        for (const prs of DIRS) for (const [i, j] of prs) {
          const cv = s.curves.find(cid => g.curves[cid].ends.includes(pt(bv[i])) && g.curves[cid].ends.includes(pt(bv[j])));
          if (cv == null) throw new Error('几何体的角点之间缺少对应的边线，不是六面体形状');
          st.eA[ekey(bv[i], bv[j])] = { t: 'C', id: cv };
        }
        for (const q of FACES) {
          const ps = q.map(i => pt(bv[i]));
          const sf = s.surfs.find(f => ps.every(p => g.surfaces[f].curves.some(cid => g.curves[cid].ends.includes(p))));
          if (sf == null) throw new Error('几何体的角点之间缺少对应的面，不是六面体形状');
          st.fA[fkey(q.map(i => bv[i]))] = sf;
        }
        return bid;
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
      if (f.loop.length !== 4) throw new Error('退化的三角形面不能拉伸');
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

    // ---------- composite edges and faces ----------
    // An entity that is not cut while a neighbour is keeps its 8 (or 4) corners, as in Magix3D where an Edge is then
    // made of several CoEdges and a Face of several CoFaces:
    //   st.chain[a_b]   = vertices inserted on the logical edge a-b, ordered from the smaller id
    //   st.tile[faceKey] = loops of the faces paving a logical face (all with the same winding)
    _path(x, y) {
      const c = this.st.chain && this.st.chain[ekey(x, y)];
      if (!c) return [x, y];
      return x < y ? [x, ...c, y] : [x, ...c.slice().reverse(), y];
    }
    _setPath(path) {
      const a = path[0], b = path[path.length - 1], inner = path.slice(1, -1), k = ekey(a, b);
      if (!this.st.chain) this.st.chain = {};
      if (!inner.length) delete this.st.chain[k]; else this.st.chain[k] = a < b ? inner : inner.reverse();
    }
    segKeys(x, y) { const p = this._path(x, y); return p.slice(1).map((v, i) => ekey(p[i], v)); }
    // leaves of a logical face, wound like the given loop
    _leaves(loop) {
      const t = this.st.tile && this.st.tile[fkey(loop)];
      if (!t) return [loop.slice()];
      const side = new Set(this._path(loop[0], loop[1]));
      let same = true;
      for (const lf of t) { const i = lf.indexOf(loop[0]); if (i >= 0) same = side.has(lf[(i + 1) % 4]); }
      return t.map(lf => same ? lf.slice() : [lf[0], lf[3], lf[2], lf[1]]);
    }

    // ---------- split ----------
    // Magix3D splitBlocks / splitAllBlocks / splitFaces / splitEdge: the cut starts on an edge and runs through the
    // blocks and 2D faces of allow = {blocks:[], faces:[]} (null: everything it meets, i.e. the whole sheet).
    // Where the cut meets an edge that already carries one inserted vertex, that vertex is used (extendSplitBlock).
    // Entities that touch the cut without being cut get composite edges / faces.
    splitEdge(key, t, allow) {
      const D = this.derive(), st = this.st;
      if (!D.edges.has(key)) throw new Error('边不存在');
      if (!(t > 1e-6 && t < 1 - 1e-6)) throw new Error('切分比例必须在 0 和 1 之间');
      const canB = b => !allow || (allow.blocks || []).includes(b), canF = f => !allow || (allow.faces || []).includes(f);
      const F2D = [[[0, 1], [3, 2]], [[0, 3], [1, 2]]];
      // logical edge -> entities having it
      const lmap = new Map(), reg = (x, y, e) => { const k = ekey(x, y); if (!lmap.has(k)) lmap.set(k, []); lmap.get(k).push(e); };
      for (const id in st.blocks) { const v = st.blocks[id].v; for (let d = 0; d < 3; d++) for (const [i, j] of DIRS[d]) if (v[i] !== v[j]) reg(v[i], v[j], { b: +id }); }
      for (const id in st.f2) { const v = st.f2[id].v; for (const prs of F2D) for (const [i, j] of prs) reg(v[i], v[j], { f: +id }); }
      const [a0, b0] = parseKey(key);
      const orient = new Map([[key, [a0, b0]]]), queue = [key], hit = new Map(), hit2 = new Map();
      while (queue.length) {
        const k = queue.pop(), [f, to] = orient.get(k);
        for (const e of lmap.get(k) || []) {
          const isB = e.b != null, id = isB ? e.b : e.f;
          if (isB ? !canB(id) : !canF(id)) continue;
          const bv = isB ? st.blocks[id].v : st.f2[id].v, prs = isB ? DIRS : F2D;
          let found = null;
          for (let d = 0; d < prs.length && !found; d++) for (const [i, j] of prs[d]) {
            if (bv[i] === f && bv[j] === to) { found = { d, same: true }; break; }
            if (bv[i] === to && bv[j] === f) { found = { d, same: false }; break; }
          }
          if (prs[found.d].some(([i, j]) => bv[i] === bv[j])) throw new Error('切分层经过退化块 B' + id + ' 的收拢方向，无法切分');
          const hm = isB ? hit : hit2;
          if (hm.has(id)) {
            const h = hm.get(id);
            if (h.d !== found.d || h.same !== found.same) throw new Error('该切分层自相交，无法切分');
            continue;
          }
          hm.set(id, found);
          for (const [i, j] of prs[found.d]) {
            const kk = ekey(bv[i], bv[j]);
            if (!orient.has(kk)) { orient.set(kk, found.same ? [bv[i], bv[j]] : [bv[j], bv[i]]); queue.push(kk); }
          }
        }
      }
      return this.commit('切分块', () => {
        const mid = new Map(), cutPrim = [], cutFace = [];
        for (const [k, [f, to]] of orient) {
          const path = this._path(f, to);
          if (path.length === 3) { mid.set(k, path[1]); continue; }   // already cut there: extend
          if (path.length > 3) throw new Error('边 E' + f + '-' + to + ' 已经由多段组成，切分位置不确定；请先处理这条复合边');
          let a = st.eA[k] ? Object.assign({}, st.eA[k]) : null;
          if (!a) {
            const ss = new Set();
            for (const fk of D.edges.get(k).faces) if (st.fA[fk] != null) ss.add(st.fA[fk]);
            if (ss.size === 1) a = { t: 'S', id: [...ss][0] };
          }
          let p = this.edgePoints(f, to, [t])[0];
          if (a && !st.eA[k]) p = this.assocProject(a, p);
          const m = this._addVertex(p, a);
          mid.set(k, m); cutPrim.push([f, m, to]);
          const n = this.N(k), n1 = n >= 2 ? Math.min(n - 1, Math.max(1, Math.round(n * t))) : 1;
          st.eN[ekey(f, m)] = n1; st.eN[ekey(m, to)] = Math.max(1, n - n1);
          if (st.eA[k]) { st.eA[ekey(f, m)] = Object.assign({}, st.eA[k]); st.eA[ekey(m, to)] = Object.assign({}, st.eA[k]); }
          if (st.eShape && st.eShape[k] === 'ortho') {
            // only the part that starts at the wall stays orthogonal to it
            const o = st.eOrt[k], part = o.from === f ? ekey(f, m) : ekey(m, to);
            st.eShape[part] = 'ortho'; st.eOrt[part] = Object.assign({}, o);
          } else if (st.eShape && st.eShape[k]) { st.eShape[ekey(f, m)] = st.eShape[k]; st.eShape[ekey(m, to)] = st.eShape[k]; }
          if (st.eNrm && st.eNrm[k]) { st.eNrm[ekey(f, m)] = st.eNrm[k].slice(); st.eNrm[ekey(m, to)] = st.eNrm[k].slice(); }
          const law = st.eLaw[k];
          if (law) {
            const fromF = law.from === f;
            st.eLaw[ekey(f, m)] = Object.assign({}, law, { from: fromF ? f : m });
            st.eLaw[ekey(m, to)] = Object.assign({}, law, { from: fromF ? m : to });
          }
          if (st.fe[k]) { delete st.fe[k]; st.fe[ekey(f, m)] = 1; st.fe[ekey(m, to)] = 1; }
        }
        // the face (p0x, p1x, p1y, p0y) is cut between mx and my: attributes of the new edge and of the two halves
        const cutQuad = (p0x, p1x, p1y, p0y, mx, my) => {
          if (mx === my) return;
          const src = ekey(p0x, p0y), ck = ekey(mx, my), old = [p0x, p1x, p1y, p0y], oldK = fkey4(old);
          const L1 = [p0x, mx, my, p0y], L2 = [mx, p1x, p1y, my];
          const tl = st.tile && st.tile[oldK];
          if (tl) {
            const ks = tl.map(fkey).sort().join('|');
            if (ks !== [fkey4(L1), fkey4(L2)].sort().join('|')) throw new Error('面 F' + loopOf(old).join('-') + ' 已被别的切分分成多片，不能再沿这个方向切');
            return;
          }
          if (!D.edges.has(ck)) {
            const n = this.N(src);
            st.eN[ck] = n;
            if (st.eLaw[src]) st.eLaw[ck] = Object.assign({}, st.eLaw[src], { from: st.eLaw[src].from === p0x ? mx : my });
          }
          const S = st.fA[oldK];
          if (S != null) { st.fA[fkey4(L1)] = S; st.fA[fkey4(L2)] = S; if (!st.eA[ck]) st.eA[ck] = { t: 'S', id: S }; }
          cutFace.push([old, L1, L2]);
        };
        const created = [], created2 = [];
        for (const [bid, h] of hit) {
          const b = st.blocks[bid], old = b.v.slice(), pairs = DIRS[h.d];
          const ms = pairs.map(([i, j]) => mid.get(ekey(old[i], old[j])));
          const va = old.slice(), vb = old.slice();
          pairs.forEach(([i, j], q) => { va[j] = ms[q]; vb[i] = ms[q]; });
          const loop = PAIR_LOOP[h.d];
          for (let q = 0; q < 4; q++) {
            const x = loop[q], y = loop[(q + 1) % 4];
            cutQuad(old[pairs[x][0]], old[pairs[x][1]], old[pairs[y][1]], old[pairs[y][0]], ms[x], ms[y]);
          }
          b.v = va;
          const nid = st.nb++;
          st.blocks[nid] = Object.assign({}, b, { id: nid, v: vb });
          if (b.gx) st.blocks[nid].gx = b.gx.slice();
          if (b.r) st.blocks[nid].r = b.r.slice();
          created.push(nid);
        }
        for (const [fid, h] of hit2) {
          const f = st.f2[fid], v = f.v.slice(), [[i0, j0], [i1, j1]] = F2D[h.d];
          const m0 = mid.get(ekey(v[i0], v[j0])), m1 = mid.get(ekey(v[i1], v[j1]));
          cutQuad(v[i0], v[j0], v[j1], v[i1], m0, m1);
          const A = v.slice(), B = v.slice();
          A[j0] = m0; A[j1] = m1; B[i0] = m0; B[i1] = m1;
          f.v = A;
          const nid = st.nf++;
          st.f2[nid] = { id: nid, v: B, g: f.g };
          created2.push(nid);
        }
        // entities that were not cut: their edge becomes a chain, their face a set of faces
        const lE = new Set(), lF = new Map();
        for (const id in st.blocks) {
          const v = st.blocks[id].v;
          for (let d = 0; d < 3; d++) for (const [i, j] of DIRS[d]) lE.add(ekey(v[i], v[j]));
          for (const q of FACES) { const lp = loopOf(q.map(i => v[i])); if (lp.length === 4) lF.set(fkey(lp), lp); }
        }
        for (const id in st.f2) { const v = st.f2[id].v; for (const prs of F2D) for (const [i, j] of prs) lE.add(ekey(v[i], v[j])); lF.set(fkey(v), v); }
        if (!st.chain) st.chain = {};
        if (!st.tile) st.tile = {};
        for (const [f, m, to] of cutPrim) {
          for (const ck of Object.keys(st.chain)) {
            const [x, y] = parseKey(ck), path = this._path(x, y);
            for (let i = 0; i + 1 < path.length; i++) if ((path[i] === f && path[i + 1] === to) || (path[i] === to && path[i + 1] === f)) { path.splice(i + 1, 0, m); this._setPath(path); break; }
          }
          if (lE.has(ekey(f, to))) this._setPath([f, m, to]);
        }
        for (const [old, L1, L2] of cutFace) {
          const oldK = fkey4(old);
          for (const tk of Object.keys(st.tile)) {
            const i = st.tile[tk].findIndex(lf => fkey(lf) === oldK);
            if (i < 0) continue;
            const lf = st.tile[tk][i], q = lf.indexOf(L1[3]), same = lf[(q + 1) % 4] === L1[0];
            st.tile[tk].splice(i, 1, ...[L1, L2].map(l => same ? l : [l[0], l[3], l[2], l[1]]));
          }
          if (lF.has(oldK)) st.tile[oldK] = [L1, L2];
        }
        return { blocks: created, faces: created2, verts: [...new Set(mid.values())] };
      });
    }

    // Magix3D extendSplitBlock / extendSplitFace: cut one block (or 2D face) through a vertex that already lies on one of its edges
    extendSplit(ent, vid) {
      const st = this.st, v = ent.b != null ? st.blocks[ent.b].v : st.f2[ent.f].v;
      const prs = ent.b != null ? DIRS.flat() : [[0, 1], [3, 2], [0, 3], [1, 2]];
      for (const [i, j] of prs) {
        const path = this._path(v[i], v[j]);
        if (path.length !== 3 || path[1] !== vid) continue;
        // the logical edge is not in derive(): start from its first segment and cut only this entity
        return this._splitLogical(v[i], v[j], ent);
      }
      throw new Error('顶点 N' + vid + ' 不在这个' + (ent.b != null ? '块' : '面') + '的某条边上（需要是别的切分留在边上的顶点）');
    }
    _splitLogical(x, y, ent) {
      // temporarily present the logical edge as a plain one so that splitEdge can start from it
      const D = this.derive(), k = ekey(x, y);
      D.edges.set(k, { key: k, a: Math.min(x, y), b: Math.max(x, y), blocks: [], faces: [] });
      try { return this.splitEdge(k, 0.5, ent.b != null ? { blocks: [ent.b] } : { faces: [ent.f] }); } finally { this._d = null; }
    }

    // Magix3D fuse2Blocks: two blocks sharing a face become one; the edges around the removed face are kept,
    // so the new block has composite edges and faces
    fuseBlocks(b1, b2) {
      const st = this.st, A = st.blocks[b1], B = st.blocks[b2];
      if (b1 === b2) throw new Error('请选择两个不同的块');
      if (this.isDegenerate(b1) || this.isDegenerate(b2)) throw new Error('退化块不能合并');
      const common = A.v.filter(v => B.v.includes(v));
      if (common.length !== 4) throw new Error('两个块必须正好共用一个面');
      const far = x => {
        const i = B.v.indexOf(x);
        for (const prs of DIRS) for (const [p, q] of prs) { if (p === i && !common.includes(B.v[q])) return B.v[q]; if (q === i && !common.includes(B.v[p])) return B.v[p]; }
      };
      const near = x => {
        const i = A.v.indexOf(x);
        for (const prs of DIRS) for (const [p, q] of prs) { if (p === i && !common.includes(A.v[q])) return A.v[q]; if (q === i && !common.includes(A.v[p])) return A.v[p]; }
      };
      const fl = FACES.map(q => q.map(i => A.v[i])).find(l => l.every(v => common.includes(v)));
      if (!fl) throw new Error('两个块共用的 4 个顶点不构成一个面');
      return this.commit('合并两个块', () => {
        if (!st.chain) st.chain = {};
        if (!st.tile) st.tile = {};
        for (let i = 0; i < 4; i++) {
          const x = fl[i], y = fl[(i + 1) % 4];
          const tiles = this._leaves([near(x), x, y, near(y)]).concat(this._leaves([x, far(x), far(y), y]));
          st.tile[fkey([near(x), far(x), far(y), near(y)])] = tiles;
        }
        for (const x of fl) this._setPath(this._path(near(x), x).concat(this._path(x, far(x)).slice(1)));
        A.v = A.v.map(v => common.includes(v) ? far(v) : v);
        delete A.r;
        delete st.blocks[b2];
        return b1;
      });
    }

    // Magix3D fuseEdges (raboutage), inverse of splitEdge without cutting blocks: the vertex between two edges of a
    // composite edge is removed. The discretisations are added; a law or an association is kept only if both agree.
    joinEdges(k1, k2) {
      const st = this.st, D = this.derive();
      const A = parseKey(k1), B = parseKey(k2), m = A.find(v => B.includes(v));
      if (m == null || k1 === k2) throw new Error('两条边必须首尾相接');
      const a = A.find(v => v !== m), b = B.find(v => v !== m);
      if (D.vBlocks.has(m)) throw new Error('顶点 N' + m + ' 是块的角点，这两条边不能接合（要去掉一层切分请用“合并两个块”）');
      for (const id in st.f2) if (st.f2[id].v.includes(m)) throw new Error('顶点 N' + m + ' 是二维面的角点，不能接合');
      if ([...D.edges.values()].filter(e => e.a === m || e.b === m).length !== 2) throw new Error('顶点 N' + m + ' 上不止这两条边，不能接合');
      for (const tk in st.tile || {}) if (st.tile[tk].some(lf => lf.includes(m))) throw new Error('顶点 N' + m + ' 还连着面内的切分线，不能接合');
      return this.commit('接合边', () => {
        const nk = ekey(a, b), same = (x, y) => JSON.stringify(x || null) === JSON.stringify(y || null);
        const n = this.N(k1) + this.N(k2);
        for (const ck of Object.keys(st.chain || {})) {
          const [x, y] = parseKey(ck), path = this._path(x, y), i = path.indexOf(m);
          if (i > 0) { path.splice(i, 1); this._setPath(path); }
        }
        if (st.fe[k1] || st.fe[k2]) { delete st.fe[k1]; delete st.fe[k2]; st.fe[nk] = 1; }
        st.eN[nk] = n;
        if (st.eA[k1] && same(st.eA[k1], st.eA[k2])) st.eA[nk] = st.eA[k1];
        delete st.verts[m].free;
        return nk;
      });
    }

    // Magix3D unrefineBlock: along the direction of an edge the block takes one node out of `ratio`
    unrefineBlock(bid, key, ratio) {
      const v = this.st.blocks[bid].v, [x, y] = parseKey(key);
      ratio = Math.max(1, ratio | 0);
      const d = DIRS.findIndex(prs => prs.some(([i, j]) => this._path(v[i], v[j]).some((p, q, arr) => q && ((arr[q - 1] === x && p === y) || (arr[q - 1] === y && p === x)))));
      if (d < 0) throw new Error('这条边不是块 B' + bid + ' 的边');
      if (this.blockN(bid)[d] % ratio) throw new Error('该方向段数 ' + this.blockN(bid)[d] + ' 不能被 ' + ratio + ' 整除');
      return this.commit('反细化块', () => {
        const b = this.st.blocks[bid], r = (b.r || [1, 1, 1]).slice();
        r[d] = ratio;
        if (r.every(q => q === 1)) delete b.r; else b.r = r;
      });
    }

    // ---------- O-grid ----------
    // propagate: a block behind an excluded face is cut too, the O-grid line goes on through it up to its opposite face
    // (Magix3D splitBlocksWithOgrid, propagate_neighbor_block)
    ogrid(bids, excl, k, nl, propagate) {
      const D = this.derive(), st = this.st;
      const B = new Set(bids.map(Number));
      excl = (excl || []).slice();
      for (let i = 0; propagate && i < excl.length; i++) {
        const f = D.faces.get(excl[i]), out = f && f.blocks.find(b => !B.has(b));
        if (out == null || !f.blocks.some(b => B.has(b))) continue;
        const bv = st.blocks[out].v, q = FACES.findIndex(l => fkey4(l.map(j => bv[j])) === excl[i]);
        if (q < 0) continue;
        B.add(out);
        excl.push(fkey4(FACES[q ^ 1].map(j => bv[j])));
        excl.splice(i--, 1);
      }
      for (const b of B) if (this.isComposite(b)) throw new Error('块 B' + b + ' 含复合边或复合面，不能做 O 型切分');
      if (!B.size) throw new Error('请先选择要做 O 型切分的块');
      if (!(k > 0.01 && k < 0.99)) throw new Error('O 型比例必须在 0 和 1 之间');
      nl = Math.max(1, nl | 0);
      for (const b of B) if (this.isDegenerate(b)) throw new Error('退化块 B' + b + ' 不能做 O 型切分');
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
          const nk = isFace ? fkey(n) : ekey(n[0], n[1]);
          if (n.length >= (isFace ? 3 : 2) && mp[nk] == null) {
            mp[nk] = mp[k];
            if (!isFace && mp[nk] && mp[nk].from === drop) mp[nk].from = keep;
          }
          delete mp[k];
        }
      };
      rekey(st.eN, false); rekey(st.eLaw, false); rekey(st.eA, false); rekey(st.eShape || {}, false); rekey(st.eNrm || {}, false); rekey(st.eOrt || {}, false); rekey(st.fA, true); rekey(st.fe, false);
      for (const k of Object.keys(st.chain || {})) {
        const [x, y] = parseKey(k), path = this._path(x, y).map(sub).filter((v, i, arr) => !i || v !== arr[i - 1]);
        delete st.chain[k];
        if (path.length > 2 && path[0] !== path[path.length - 1]) this._setPath(path);
      }
      for (const k of Object.keys(st.tile || {})) {
        const lv = st.tile[k].map(lf => lf.map(sub));
        delete st.tile[k];
        if (lv.every(lf => new Set(lf).size === 4)) st.tile[fkey([...new Set(parseKey(k).map(sub))])] = lv;
      }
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
    // Magix3D snapVertices: drop is fused into keep; with mid the kept vertex goes to the middle of the two
    fuseVertexPairs(pairs, mid, label) {
      return this.commit(label || '合并顶点', () => {
        for (const [keep, drop] of pairs) {
          if (keep === drop) continue;
          if (mid) this.st.verts[keep].p = V.lerp(this.vp(keep), this.vp(drop), 0.5);
          this._mergePair(keep, drop);
        }
        this._checkBlocks();
      });
    }
    mergeVertices(keep, drop, mid) { return this.fuseVertexPairs([[keep, drop]], mid); }
    // pairs the vertices of two loops by proximity (the pairing with the smallest total distance)
    _pairLoops(A, B) {
      const n = A.length, cands = [];
      for (let s = 0; s < n; s++) for (const dir of [1, -1]) cands.push(A.map((_, i) => B[((s + dir * i) % n + n) % n]));
      let best = null, bd = Infinity;
      for (const c of cands) {
        let d = 0;
        for (let i = 0; i < n; i++) d += V.dist(this.vp(A[i]), this.vp(c[i]));
        if (d < bd) { bd = d; best = c; }
      }
      return A.map((a, i) => [a, best[i]]);
    }
    fuseEdges(k1, k2, mid) {
      if (k1 === k2) throw new Error('请选择两条不同的边');
      return this.fuseVertexPairs(this._pairLoops(parseKey(k1), parseKey(k2)), mid, '合并边');
    }
    fuseFaces(f1, f2, mid) {
      const D = this.derive(), A = D.faces.get(f1), B = D.faces.get(f2);
      if (!A || !B || f1 === f2) throw new Error('请选择两个不同的块面');
      if (A.loop.length !== B.loop.length) throw new Error('两个面的顶点数不同');
      return this.fuseVertexPairs(this._pairLoops(A.loop, B.loop), mid, '合并面');
    }

    // Magix3D insertHole: the selected faces between blocks are duplicated; a vertex is duplicated
    // only when its blocks are no longer connected to each other without crossing a selected face
    insertHole(fks) {
      const D = this.derive(), st = this.st, cut = new Set(fks);
      if (!cut.size) throw new Error('请先选择块之间的公共面');
      for (const fk of cut) if (D.faces.get(fk).blocks.length !== 2) throw new Error('只能选两个块之间的公共面');
      return this.commit('插入孔', () => {
        const rep = new Map();   // block -> (old vertex -> new vertex)
        let n = 0;
        const vs = new Set();
        for (const fk of cut) D.faces.get(fk).loop.forEach(v => vs.add(v));
        for (const v of vs) {
          const bl = D.vBlocks.get(v), comp = new Map(bl.map(b => [b, b]));
          const find = b => { while (comp.get(b) !== b) b = comp.get(b); return b; };
          for (const b of bl) for (const q of FACES) {
            const lp = q.map(i => st.blocks[b].v[i]);
            if (!lp.includes(v)) continue;
            const k = fkey([...new Set(lp)]);
            if (cut.has(k) || !D.faces.has(k)) continue;
            for (const o of D.faces.get(k).blocks) if (o !== b && comp.has(o)) comp.set(find(o), find(b));
          }
          const roots = [...new Set(bl.map(find))].sort((x, y) => x - y);
          for (const r of roots.slice(1)) {
            const nv = this._addVertex(this.vp(v), st.verts[v].a ? Object.assign({}, st.verts[v].a) : null);
            n++;
            for (const b of bl) if (find(b) === r) { if (!rep.has(b)) rep.set(b, new Map()); rep.get(b).set(v, nv); }
          }
        }
        this._remapBlocks(rep);
        const D2 = (this._d = null, this.derive());
        for (const fk of cut) if (D2.faces.has(fk) && D2.faces.get(fk).blocks.length === 2) throw new Error('面 F' + fk.replace(/_/g, '-') + ' 的顶点都仍被未选的面连着，无法分开；请把围成一圈的公共面一起选中');
        return n;
      });
    }
    // replaces vertices block by block and carries the edge / face attributes over to the renamed entities
    _remapBlocks(rep) {
      const st = this.st;
      for (const [bid, mp] of rep) {
        const b = st.blocks[bid], old = b.v.slice(), m = v => mp.has(v) ? mp.get(v) : v;
        for (let d = 0; d < 3; d++) for (const [i, j] of DIRS[d]) {
          if (old[i] === old[j]) continue;
          const ok = ekey(old[i], old[j]), nk = ekey(m(old[i]), m(old[j]));
          if (ok === nk) continue;
          if (st.eN[ok] != null) st.eN[nk] = st.eN[ok];
          if (st.eLaw[ok]) st.eLaw[nk] = Object.assign({}, st.eLaw[ok], { from: m(st.eLaw[ok].from) });
          if (st.eA[ok]) st.eA[nk] = Object.assign({}, st.eA[ok]);
        }
        for (const q of FACES) {
          const lp = [...new Set(q.map(i => old[i]))], ok = fkey(lp), nk = fkey(lp.map(m));
          if (ok !== nk && st.fA[ok] != null) st.fA[nk] = st.fA[ok];
        }
        b.v = old.map(m);
      }
    }
    // Magix3D copy: new blocks on new vertices, same discretisation and associations; offset moves the copy
    copyBlocks(bids, group, offset) {
      if (!bids.length) throw new Error('请先选择块');
      return this.commit('复制块', () => this._copyBlocks(bids, group, offset));
    }
    _copyBlocks(bids, group, offset) {
      const st = this.st, mp = new Map(), rep = new Map(), out = [];
      for (const v of this.blockVerts(bids)) mp.set(v, this._addVertex(offset ? V.add(this.vp(v), offset) : this.vp(v), !offset && st.verts[v].a ? Object.assign({}, st.verts[v].a) : null));
      for (const b of bids) {
        const id = st.nb++;
        st.blocks[id] = { id, v: st.blocks[b].v.slice(), g: group != null ? group : st.blocks[b].g };
        rep.set(id, mp); out.push(id);
      }
      this._remapBlocks(rep);
      if (offset) { const news = new Set(mp.values()); for (const mpA of [st.eA, st.fA]) for (const k of Object.keys(mpA)) if (parseKey(k).some(v => news.has(v))) delete mpA[k]; }
      return out;
    }
    // Magix3D extract: the blocks are detached from the rest of the topology and put in a group
    extractBlocks(bids, group) {
      if (!bids.length) throw new Error('请先选择块');
      return this.commit('提取块', () => {
        const out = this._copyBlocks(bids, group || null);
        for (const b of bids) delete this.st.blocks[b];
        return out;
      });
    }

    // ---------- groups ----------
    // a block has a primary group b.g (its PSOLID in the BDF) and further ones in b.gx;
    // vertices, edges and faces are listed in st.grp[name] = {v:[], e:[], f:[]}
    blockGroups(b) { return [this.st.blocks[b].g].concat(this.st.blocks[b].gx || []).filter(Boolean); }
    entityGroups(t, id) {
      const g = this.st.grp || {};
      return Object.keys(g).filter(n => g[n][t].includes(id));
    }
    // mode = 'add' | 'remove' | 'set' (Magix3D addToGroup / removeFromGroup / setGroup); sel = {verts, edges, faces, blocks}
    editGroup(mode, sel, name) {
      name = String(name || '').trim();
      if (mode !== 'set' && !name) throw new Error('请填写组名');
      const st = this.st;
      return this.commit({ add: '加入分组', remove: '移出分组', set: '设置分组' }[mode], () => {
        for (const b of sel.blocks || []) {
          let gs = this.blockGroups(b);
          if (mode === 'set') gs = name ? [name] : [];
          else if (mode === 'add') { if (!gs.includes(name)) gs.push(name); }
          else gs = gs.filter(x => x !== name);
          st.blocks[b].g = gs[0] || '';
          if (gs.length > 1) st.blocks[b].gx = gs.slice(1); else delete st.blocks[b].gx;
        }
        const grp = st.grp || (st.grp = {});
        for (const [t, ids] of [['v', sel.verts || []], ['e', sel.edges || []], ['f', sel.faces || []]]) for (const id of ids) {
          if (mode !== 'add') for (const n in grp) if (mode === 'set' || n === name) grp[n][t] = grp[n][t].filter(x => x !== id);
          if (mode !== 'remove' && name) {
            if (!grp[name]) grp[name] = { v: [], e: [], f: [] };
            if (!grp[name][t].includes(id)) grp[name][t].push(id);
          }
        }
      });
    }

    // Magix3D alignVerticesOnSurface: the vertex goes to the intersection of the line (p1, p2) with the surface
    // and is associated with it; as in Magix3D exactly one intersection is required
    alignOnSurface(vid, p1, p2, sid) {
      const s = this.geom.surfaces[sid];
      if (!(V.dist(p1, p2) > 0)) throw new Error('两个参考点重合');
      const hits = BH.surfLineHits(s, p1, V.sub(p2, p1));
      if (hits.length !== 1) throw new Error(hits.length ? '直线与几何面 S' + sid + ' 有 ' + hits.length + ' 个交点，无法确定对齐位置' : '直线与几何面 S' + sid + ' 没有交点');
      return this.commit('对齐到几何面', () => { const v = this.st.verts[vid]; v.p = hits[0]; v.a = { t: 'S', id: sid }; });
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
        this._checkBlocks();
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
    // Magix3D alignVertices: projection on the segment (v1, v2); a vertex that would land on an end is spread evenly
    // instead, and a vertex associated with a curve or a surface is projected back on it (at most 10 rounds)
    alignVertices(vids, v1, v2) {
      const a = this.vp(v1), b = this.vp(v2), d = V.sub(b, a), l2 = V.dot(d, d);
      if (!(l2 > 0)) throw new Error('两个参考顶点重合');
      const list = vids.filter(id => id !== v1 && id !== v2), n = list.length;
      return this.commit('对齐顶点', () => {
        list.forEach((id, i) => {
          const v = this.st.verts[id];
          const onSeg = p => {
            const t = V.dot(V.sub(p, a), d) / l2;
            return t <= 0 || t >= 1 ? V.lerp(a, b, (n - i) / (n + 1)) : V.add(a, V.mul(d, t));
          };
          let p = onSeg(v.p);
          if (v.a && v.a.t !== 'P') for (let it = 0; it < 10; it++) {
            const q = this.assocProject(v.a, p);
            if (V.dist(q, p) < 1e-12 * Math.sqrt(l2)) { p = q; break; }
            p = this.assocProject(v.a, onSeg(q));
          }
          v.p = p;
        });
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
          for (let i = 0; i < f.loop.length; i++) setE(ekey(f.loop[i], f.loop[(i + 1) % f.loop.length]), true);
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
          for (let i = 0; i < f.loop.length && ok; i++) {
            const a = st.eA[ekey(f.loop[i], f.loop[(i + 1) % f.loop.length])];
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
      for (const [k, f] of D.faces) if (f.blocks.length === 1 || (!f.blocks.length && f.f2 != null)) {
        faces.push(k);
        for (let i = 0; i < f.loop.length; i++) { verts.add(f.loop[i]); edges.add(ekey(f.loop[i], f.loop[(i + 1) % f.loop.length])); }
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

    // ---------- free vertices, edges, 2D faces ----------
    // Magix3D newTopoVertex / newTopoEdge / newFreeTopoOnGeometry(surface): entities that belong to no block
    createVertex(p, a) {
      return this.commit('创建顶点', () => { const id = this._addVertex(a ? this.assocProject(a, p) : p, a); this.st.verts[id].free = 1; return id; });
    }
    createEdge(v1, v2) {
      const k = ekey(v1, v2);
      if (v1 === v2) throw new Error('请选择两个不同的顶点');
      if (this.derive().edges.has(k) || (this.st.chain && this.st.chain[k])) throw new Error('这两个顶点之间已经有边');
      return this.commit('创建边', () => { this.st.fe[k] = 1; return k; });
    }
    // vertex associated with a geometric point (created when there is none yet)
    _vertexOnPoint(pid) {
      for (const id in this.st.verts) { const a = this.st.verts[id].a; if (a && a.t === 'P' && a.id === pid) return +id; }
      return this._addVertex(this.geom.points[pid].p, { t: 'P', id: pid });
    }
    createEdgeOnCurve(cid) {
      const c = this.geom.curves[cid];
      if (c.closed || c.ends.length !== 2 || c.ends[0] === c.ends[1]) throw new Error('闭合曲线没有两个端点，不能直接建一条边');
      return this.commit('由曲线创建边', () => {
        const k = ekey(this._vertexOnPoint(c.ends[0]), this._vertexOnPoint(c.ends[1]));
        if (this.derive().edges.has(k)) throw new Error('这条曲线两端的顶点之间已经有边');
        this.st.fe[k] = 1; this.st.eA[k] = { t: 'C', id: cid };
        return k;
      });
    }
    _addFace2(v, group) {
      const st = this.st;
      if (new Set(v).size !== 4) throw new Error('需要 4 个不同的顶点');
      const k = fkey(v);
      for (const id in st.f2) if (fkey(st.f2[id].v) === k) throw new Error('这 4 个顶点上已经有二维面');
      const id = st.nf++;
      st.f2[id] = { id, v: v.slice(), g: group || '' };
      for (let i = 0; i < 4; i++) delete st.fe[ekey(v[i], v[(i + 1) % 4])];
      return id;
    }
    createFace(vids, group) {
      if (vids.length !== 4) throw new Error('请按绕一圈的顺序选 4 个顶点');
      return this.commit('创建二维面', () => this._addFace2(vids, group));
    }
    // the 4 corner points and 4 curves of a four-sided surface, in loop order; null otherwise
    _surfLoop(sid) {
      const g = this.geom, cs = g.surfaces[sid].curves.map(c => g.curves[c]);
      if (cs.length !== 4 || cs.some(c => c.ends.length !== 2 || c.ends[0] === c.ends[1])) return null;
      const pts = [cs[0].ends[0]], curves = [], left = cs.slice();
      for (let i = 0; i < 4; i++) {
        const q = left.findIndex(c => c.ends.includes(pts[i]));
        if (q < 0) return null;
        const c = left.splice(q, 1)[0];
        curves.push(c.id); pts.push(c.ends[0] === pts[i] ? c.ends[1] : c.ends[0]);
      }
      return pts[4] === pts[0] && new Set(pts).size === 4 ? { pts: pts.slice(0, 4), curves } : null;
    }
    // mode 'structured': four-sided surface, vertices on its points, edges on its curves, face on the surface
    // mode 'free': no association for the vertices and the edges; the face is associated when assoc is true
    createFaceOnSurface(sid, mode, assoc, group) {
      const s = this.geom.surfaces[sid], lp = this._surfLoop(sid);
      if (mode === 'unstructured') throw new Error('非结构面需要三角形网格，BlockHex 只生成四边形 / 六面体，未实现');
      if (mode === 'structured' && !lp) throw new Error('几何面 S' + sid + ' 不是由 4 条边围成的，不能建结构面（可用“自由面”）');
      return this.commit('由曲面创建面', () => {
        const st = this.st;
        let v;
        if (mode === 'structured') {
          v = lp.pts.map(p => this._vertexOnPoint(p));
          lp.curves.forEach((c, i) => { st.eA[ekey(v[i], v[(i + 1) % 4])] = { t: 'C', id: c }; });
        } else if (lp) v = lp.pts.map(p => this._addVertex(this.geom.points[p].p));
        else {
          // bounding rectangle of the surface in its mean plane
          const ext = [0, 1, 2].map(k => s.bbox[1][k] - s.bbox[0][k]), n = s.fit.type === 'plane' ? s.fit.n : [0, 1, 2].map(k => k === ext.indexOf(Math.min(...ext)) ? 1 : 0);
          const [u, w] = BH.geomInternals.basis(n), c = s.center;
          let r = [Infinity, -Infinity, Infinity, -Infinity];
          for (let o = 0; o < s.tri.length; o += 3) { const d = [s.tri[o] - c[0], s.tri[o + 1] - c[1], s.tri[o + 2] - c[2]], x = V.dot(d, u), y = V.dot(d, w); r = [Math.min(r[0], x), Math.max(r[1], x), Math.min(r[2], y), Math.max(r[3], y)]; }
          v = [[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]].map(([x, y]) => this._addVertex(V.add(c, V.add(V.mul(u, x), V.mul(w, y)))));
        }
        const id = this._addFace2(v, group);
        if (mode === 'structured' || assoc) st.fA[fkey(v)] = sid;
        return id;
      });
    }

    // Magix3D splitFacesWithOgrid: O-grid in a set of 2D faces; excl = boundary edges without a ring face
    ogridFaces(fids, excl, k, nl) {
      const st = this.st, F = new Set(fids.map(Number));
      if (!F.size) throw new Error('请先选择二维面');
      if (!(k > 0.01 && k < 0.99)) throw new Error('O 型比例必须在 0 和 1 之间');
      nl = Math.max(1, nl | 0);
      const cnt = new Map(), ex = new Set(excl || []);
      for (const id of F) {
        const v = st.f2[id].v;
        if (st.tile && st.tile[fkey(v)]) throw new Error('复合面不能做 O 型切分');
        for (let i = 0; i < 4; i++) { const ek = ekey(v[i], v[(i + 1) % 4]); if (!cnt.has(ek)) cnt.set(ek, []); cnt.get(ek).push({ id, x: v[i], y: v[(i + 1) % 4] }); }
      }
      for (const e of ex) if (!cnt.has(e) || cnt.get(e).length !== 1) throw new Error('排除边必须是所选面组的外边');
      const active = [...cnt].filter(([ek, l]) => l.length === 1 && !ex.has(ek)).map(([ek, l]) => Object.assign({ key: ek }, l[0]));
      if (!active.length) throw new Error('不能把所有边都排除');
      const VA = new Set();
      for (const e of active) { VA.add(e.x); VA.add(e.y); }
      const centre = v => {
        // internal edges at v (shared inside the selection, or excluded): the vertex slides along them, else towards the face centre
        const inner = [...cnt].filter(([ek, l]) => (l.length === 2 || ex.has(ek)) && parseKey(ek).includes(v)).map(([ek]) => parseKey(ek).find(x => x !== v));
        if (inner.length) return V.mean(inner.map(o => V.lerp(this.vp(v), this.vp(o), 0.5)));
        const f = [...F].find(id => st.f2[id].v.includes(v));
        return V.mean(st.f2[f].v.map(x => this.vp(x)));
      };
      const centres = new Map([...VA].map(v => [v, centre(v)]));
      return this.commit('面 O 型切分', () => {
        const map = new Map();
        for (const v of VA) {
          const c = centres.get(v);
          let p = V.add(c, V.mul(V.sub(this.vp(v), c), k)), a = null;
          const exA = [...ex].filter(ek => parseKey(ek).includes(v)).map(ek => st.eA[ek]).filter(Boolean);
          if (exA.length === 1) { a = Object.assign({}, exA[0]); p = this.assocProject(a, p); }
          map.set(v, this._addVertex(p, a));
        }
        const m = v => map.has(v) ? map.get(v) : v, activeK = new Set(active.map(e => e.key)), ring = [];
        for (const id of F) {
          const f = st.f2[id], old = f.v.slice(), S = st.fA[fkey(old)];
          for (let i = 0; i < 4; i++) {
            const x = old[i], y = old[(i + 1) % 4], ok = ekey(x, y), nk = ekey(m(x), m(y));
            if (ok === nk) continue;
            if (st.eN[ok] != null) st.eN[nk] = st.eN[ok];
            if (st.eLaw[ok]) st.eLaw[nk] = Object.assign({}, st.eLaw[ok], { from: m(st.eLaw[ok].from) });
            if (st.eA[ok] && !activeK.has(ok)) st.eA[nk] = Object.assign({}, st.eA[ok]);
            else if (S != null) st.eA[nk] = { t: 'S', id: S };
          }
          f.v = old.map(m);
          if (S != null) st.fA[fkey(f.v)] = S;
        }
        for (const e of active) {
          const S = st.fA[fkey(st.f2[e.id].v)], lp = [e.x, e.y, m(e.y), m(e.x)], nid = st.nf++;
          st.f2[nid] = { id: nid, v: lp, g: st.f2[e.id].g };
          ring.push(nid);
          if (S != null) st.fA[fkey(lp)] = S;
          for (const v of [e.x, e.y]) { st.eN[ekey(v, m(v))] = nl; if (S != null && !st.eA[ekey(v, m(v))]) st.eA[ekey(v, m(v))] = { t: 'S', id: S }; }
        }
        return { ring, inner: [...F] };
      });
    }

    // Magix3D makeBlocksByRevol: blocks by revolution of the 2D faces around the X axis.
    // portion 'quarter' | 'half' | 'full'; trace = an edge of the O-grid line drawn in the 2D faces (or null);
    // ratio moves the 45-degree vertices of that line: 1 -> square central block (radius * sqrt(2)), 0 -> on the circle.
    // Copies are made at 0/45/90 (quarter), 0/45/135/180 (half), 45/135/225/315 (full), as Magix3D does.
    revolve(trace, portion, ratio) {
      const st = this.st, D = this.derive(), ids = Object.keys(st.f2).map(Number);
      if (!ids.length) throw new Error('没有二维面可旋转');
      const angles = { quarter: [0, 45, 90], half: [0, 45, 135, 180], full: [45, 135, 225, 315] }[portion];
      if (!angles) throw new Error('旋转范围必须是 quarter / half / full');
      if (ratio == null) ratio = 1;
      let scale = 0;
      for (const id of ids) for (const v of st.f2[id].v) scale = Math.max(scale, V.len(this.vp(v)));
      const onAxis = v => Math.hypot(this.vp(v)[1], this.vp(v)[2]) < 1e-9 * (scale || 1);
      for (const id of ids) { const v = st.f2[id].v; if ((st.tile && st.tile[fkey(v)]) || v.some((x, i) => st.chain && st.chain[ekey(x, v[(i + 1) % 4])])) throw new Error('二维面含复合边，不能旋转'); }
      // edges of the 2D faces, and the O-grid line: it goes straight on across each vertex
      const e2 = new Map();
      for (const id of ids) { const v = st.f2[id].v; for (let i = 0; i < 4; i++) { const k = ekey(v[i], v[(i + 1) % 4]); if (!e2.has(k)) e2.set(k, []); e2.get(k).push(id); } }
      const T = new Set();
      if (trace != null) {
        if (!e2.has(trace)) throw new Error('O 型线必须是二维面的一条边');
        const queue = [trace];
        T.add(trace);
        while (queue.length) {
          const k = queue.pop();
          for (const v of parseKey(k)) {
            const next = [...e2.keys()].filter(o => o !== k && parseKey(o).includes(v) && !e2.get(o).some(f => e2.get(k).includes(f)));
            if (next.length === 1 && !T.has(next[0])) { T.add(next[0]); queue.push(next[0]); }
          }
        }
      }
      const under = new Set(), stack = ids.filter(id => T.size && st.f2[id].v.filter(onAxis).length === 2);
      while (stack.length) {
        const id = stack.pop();
        if (under.has(id)) continue;
        under.add(id);
        const v = st.f2[id].v;
        for (let i = 0; i < 4; i++) { const k = ekey(v[i], v[(i + 1) % 4]); if (!T.has(k)) for (const o of e2.get(k)) if (!under.has(o)) stack.push(o); }
      }
      const centre = [];
      for (const id of under) {
        const v = st.f2[id].v, i = [0, 1, 2, 3].find(q => onAxis(v[q]) && onAxis(v[(q + 1) % 4]));
        if (i == null || !T.has(ekey(v[(i + 2) % 4], v[(i + 3) % 4]))) throw new Error('O 型线下方的面必须一边在旋转轴上、对边在 O 型线上（只能有一层）');
        centre.push({ id, a1: v[i], a2: v[(i + 1) % 4], t2: v[(i + 2) % 4], t1: v[(i + 3) % 4] });
      }
      const TV = new Set();
      for (const k of T) parseKey(k).forEach(v => { if (!onAxis(v)) TV.add(v); });
      return this.commit('旋转生成块', () => {
        const s = ratio * (Math.SQRT2 - 1) + 1, copies = new Map(), orig = new Map(Object.keys(st.verts).map(id => [+id, st.verts[id].p.slice()]));
        const at = (v, q) => {
          if (onAxisOrig(v)) return v;
          const key = v + ':' + q;
          if (copies.has(key)) return copies.get(key);
          const p0 = orig.get(v), a = angles[q] * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), f = angles[q] % 90 === 45 && TV.has(v) ? s : 1;
          const p = [p0[0], f * (c * p0[1] - sn * p0[2]), f * (sn * p0[1] + c * p0[2])];
          let id;
          if (q === 0) { id = v; if (angles[0] !== 0) { st.verts[v].p = p; st.verts[v].a = null; } }
          else id = this._addVertex(p);
          copies.set(key, id);
          return id;
        };
        const onAxisOrig = v => Math.hypot(orig.get(v)[1], orig.get(v)[2]) < 1e-9 * (scale || 1);
        const nA = angles.length, nSec = portion === 'full' ? 4 : nA - 1, out = [];
        const nr = centre.length ? this.N(ekey(centre[0].a1, centre[0].t1)) : 0;
        const nAz = q => !centre.length ? st.defN : (portion === 'quarter' ? nr : portion === 'full' ? 2 * nr : (q === 1 ? 2 * nr : nr));
        const attrs = [];
        for (const [k] of e2) { const [x, y] = parseKey(k); attrs.push([x, y, st.eN[k], st.eLaw[k]]); }
        const groupOf = id => st.f2[id].g;
        for (const id of ids) {
          if (under.has(id)) continue;
          const v = st.f2[id].v;
          for (let q = 0; q < nSec; q++) {
            const q1 = (q + 1) % nA, bv = v.map(x => at(x, q)).concat(v.map(x => at(x, q1))), bid = st.nb++;
            st.blocks[bid] = { id: bid, v: this._orient(bv), g: groupOf(id) };
            out.push(bid);
            for (const x of v) if (!onAxisOrig(x)) st.eN[ekey(at(x, q), at(x, q1))] = nAz(q);
          }
        }
        for (const c of centre) {
          const bid = st.nb++;
          const row = t => portion === 'quarter' ? [at(t, 0), at(t, 1), at(t, 2)] : angles.map((_, q) => at(t, q));
          const bv = portion === 'quarter' ? [c.a1].concat(row(c.t1), [c.a2], row(c.t2)) : row(c.t1).concat(row(c.t2));
          st.blocks[bid] = { id: bid, v: this._orient(bv), g: groupOf(c.id) };
          out.push(bid);
          for (const t of [c.t1, c.t2]) {
            for (let q = 0; q < nSec; q++) st.eN[ekey(at(t, q), at(t, (q + 1) % nA))] = nAz(q);
            if (portion === 'half') st.eN[ekey(at(t, 0), at(t, 3))] = 2 * nr;
          }
        }
        for (const [x, y, n, law] of attrs) for (let q = 0; q < nA; q++) {
          const k = ekey(at(x, q), at(y, q));
          if (at(x, q) === at(y, q)) continue;
          if (n != null) st.eN[k] = n;
          if (law) st.eLaw[k] = Object.assign({}, law, { from: at(law.from, q) });
        }
        for (const id of ids) delete st.f2[id];
        if (angles[0] !== 0) { st.eA = {}; st.fA = {}; }
        this._d = null;
        this._checkBlocks();
        return out;
      });
    }

    // ---------- destruction ----------
    // Magix3D destroy(entities, propagate): what uses a destroyed entity is destroyed with it; with propagate
    // (keepLower = false) the entities of lower dimension that are left unused disappear too, otherwise they stay
    // as free vertices / edges / 2D faces
    deleteEntities(sel, keepLower) {
      const st = this.st, D = this.derive();
      const vs = new Set(sel.verts || []), es = new Set(sel.edges || []), fs = new Set(sel.faces || []), bs = new Set(sel.blocks || []);
      if (!vs.size && !es.size && !fs.size && !bs.size) throw new Error('请先选择要删除的实体');
      for (const v of vs) for (const [k, e] of D.edges) if (e.a === v || e.b === v) es.add(k);
      for (const k of es) for (const fk of D.edges.get(k).faces) fs.add(fk);
      const f2del = new Set();
      for (const fk of fs) { const F = D.faces.get(fk); F.blocks.forEach(b => bs.add(b)); if (F.f2 != null) f2del.add(F.f2); (F.in2 || []).forEach(x => f2del.add(x)); }
      return this.commit('删除拓扑实体', () => {
        const keepF = [], keepE = [], keepV = [];
        for (const b of bs) {
          const v = st.blocks[b].v;
          if (keepLower) for (const q of FACES) { const lp = loopOf(q.map(i => v[i])); if (lp.length === 4 && !fs.has(fkey(lp))) keepF.push(lp); }
          delete st.blocks[b];
        }
        for (const id of f2del) {
          const v = st.f2[id].v;
          if (keepLower) for (let i = 0; i < 4; i++) { const k = ekey(v[i], v[(i + 1) % 4]); if (!es.has(k)) keepE.push(k); }
          delete st.f2[id];
        }
        for (const k of es) { if (st.fe[k]) delete st.fe[k]; if (keepLower) parseKey(k).forEach(v => { if (!vs.has(v)) keepV.push(v); }); }
        for (const v of vs) if (st.verts[v]) delete st.verts[v].free;
        this._d = null;
        const D2 = this.derive();
        for (const lp of keepF) if (!D2.faces.has(fkey(lp)) && !Object.values(st.f2).some(f => fkey(f.v) === fkey(lp))) { const id = st.nf++; st.f2[id] = { id, v: lp, g: '' }; }
        this._d = null;
        const D3 = this.derive();
        for (const k of keepE) if (!D3.edges.has(k) && !(st.chain && st.chain[k])) st.fe[k] = 1;
        for (const v of keepV) st.verts[v].free = 1;
        return { blocks: bs.size, faces: f2del.size };
      });
    }

    isComposite(bid) {
      const v = this.st.blocks[bid].v, st = this.st;
      return DIRS.some(prs => prs.some(([i, j]) => st.chain && st.chain[ekey(v[i], v[j])])) || FACES.some(q => st.tile && st.tile[fkey4(q.map(i => v[i]))]);
    }
    // after a change of segment counts: restores "opposite sides carry the same count" on entities with composite
    // edges (Magix3D setNbMeshingEdges with constraint). fixed = edges the user has just set, they are not touched
    _balance(fixed) {
      const st = this.st;
      if (!st.chain || !Object.keys(st.chain).length) return;
      fixed = new Set(fixed || []);
      for (let it = 0; it < 200; it++) {
        this._d = null;
        const D = this.derive(), groups = [];
        for (const id in st.blocks) { const v = st.blocks[id].v; for (const prs of DIRS) groups.push(prs.filter(([i, j]) => v[i] !== v[j]).map(([i, j]) => [v[i], v[j]])); }
        for (const id in st.f2) { const v = st.f2[id].v; groups.push([[v[0], v[1]], [v[3], v[2]]], [[v[0], v[3]], [v[1], v[2]]]); }
        for (const k in st.tile) for (const v of st.tile[k]) groups.push([[v[0], v[1]], [v[3], v[2]]], [[v[0], v[3]], [v[1], v[2]]]);
        const bad = groups.find(g => new Set(g.map(([x, y]) => this.N(ekey(x, y)))).size > 1);
        if (!bad) return;
        const Ns = bad.map(([x, y]) => this.N(ekey(x, y)));
        let ti = bad.findIndex(([x, y]) => this.segKeys(x, y).every(k => fixed.has(k)));
        if (ti < 0) ti = bad.findIndex(([x, y]) => this.segKeys(x, y).some(k => fixed.has(k)));
        if (ti < 0) ti = Ns.indexOf(Math.max(...Ns));
        bad.forEach(([x, y], i) => {
          if (this.N(ekey(x, y)) === Ns[ti]) return;
          const k = this.segKeys(x, y).reverse().find(q => !fixed.has(q));
          const nv = k ? this.N(k) + Ns[ti] - this.N(ekey(x, y)) : 0;
          if (nv < 1) throw new Error('段数约束冲突：边 E' + x + '-' + y + ' 无法调整到 ' + Ns[ti] + ' 段');
          for (const kk of D.classes.get(D.edges.get(k).cls)) { st.eN[kk] = nv; fixed.add(kk); }
        });
      }
      throw new Error('段数约束无法收敛');
    }

    // ---------- discretisation ----------
    setEdgeN(keys, n) {
      n = Math.max(1, n | 0);
      const D = this.derive();
      return this.commit('设置段数', () => {
        const fixed = [];
        for (const k of keys) for (const kk of D.classes.get(D.edges.get(k).cls)) { this.st.eN[kk] = n; fixed.push(kk); }
        this._balance(fixed);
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
        this._balance();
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
    setGroup(bids, name) { return this.editGroup('set', { blocks: bids }, name); }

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
      if (BH.exactKernel) BH.exactKernel.release();
      this.geom = BH.emptyGeometry(); this.sources = []; this.joins = [];
      for (const id in this.st.verts) this.st.verts[id].a = null;
      this.st.eA = {}; this.st.fA = {};
      this._d = null;
      this.undoStack = []; this.redoStack = []; this.mesh = null;
    }

    // ---------- session ----------
    toJSON() { return { format: 'blockhex-1', st: this.st, sources: this.sources, joins: this.joins }; }
    loadState(st) { this.st = Object.assign(emptyState(), st); this._d = null; this.mesh = null; this.undoStack = []; this.redoStack = []; }
  }

  BH.Model = Model;
})(typeof window !== 'undefined' ? window : globalThis);
