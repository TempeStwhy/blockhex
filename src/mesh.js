(function (G) {
  'use strict';
  const BH = G.BH, V = BH.V, ekey = BH.ekey, fkey = BH.fkey, parseKey = BH.parseKey;

  // node parameters t[0..n] in [0,1], measured from the law origin
  BH.lawParams = function (law, n, L) {
    const t = new Array(n + 1);
    const type = law ? law.type : 'uni';
    const fromSizes = sz => { let s = 0; t[0] = 0; for (let i = 0; i < n; i++) { s += sz[i]; t[i + 1] = s; } for (let i = 0; i <= n; i++) t[i] /= s; t[n] = 1; };
    if (type === 'geo') {
      const r = law.r > 0 ? law.r : 1, sz = [];
      for (let i = 0; i < n; i++) sz.push(Math.pow(r, i));
      fromSizes(sz);
    } else if (type === 'bigeo') {
      const r1 = law.r > 0 ? law.r : 1, r2 = law.r2 > 0 ? law.r2 : 1, sz = [];
      for (let i = 0; i < n; i++) sz.push(Math.min(Math.pow(r1, i), Math.pow(r2, n - 1 - i)));
      fromSizes(sz);
    } else if (type === 'hyp' && n >= 2 && L > 0 && law.s1 > 0 && law.s2 > 0) {
      // two-sided tanh stretching (Vinokur) with imposed first / last lengths
      const d1 = law.s1 / L, d2 = law.s2 / L, A = Math.sqrt(d2 / d1), Bv = 1 / (n * Math.sqrt(d1 * d2));
      let delta = 0;
      if (Bv > 1.0001) {
        let lo = 1e-6, hi = 50;
        for (let it = 0; it < 80; it++) { const m = 0.5 * (lo + hi); if (Math.sinh(m) / m < Bv) lo = m; else hi = m; }
        delta = 0.5 * (lo + hi);
      }
      for (let i = 0; i <= n; i++) {
        const xi = i / n;
        const u = delta > 0 ? 0.5 * (1 + Math.tanh(delta * (xi - 0.5)) / Math.tanh(delta / 2)) : xi;
        t[i] = u / (A + (1 - A) * u);
      }
      t[0] = 0; t[n] = 1;
    } else if (type === 'beta' && law.beta > 1) {
      const b = law.beta, q = (b + 1) / (b - 1);
      for (let i = 0; i <= n; i++) { const e = Math.pow(q, 1 - i / n); t[i] = ((b + 1) - (b - 1) * e) / (e + 1); }
      t[0] = 0; t[n] = 1;
    } else {
      for (let i = 0; i <= n; i++) t[i] = i / n;
    }
    return t;
  };

  // Magix3D discretiseTransfinie (2D): pts is a (n1+1)x(n2+1) grid of points with the boundary filled
  function tfi2(n1, n2, pts) {
    const M = n1 + 1;
    const cumul = (start, inc, n) => {
      const u = new Array(n + 1); u[0] = 0;
      for (let i = 1; i <= n; i++) u[i] = u[i - 1] + V.dist(pts[start + (i - 1) * inc], pts[start + i * inc]);
      if (u[n] < 1e-300) for (let i = 1; i <= n; i++) u[i] = i / n; else for (let i = 1; i <= n; i++) u[i] /= u[n];
      return u;
    };
    const ui0 = cumul(0, 1, n1), uiN = cumul(M * n2, 1, n1), u0j = cumul(0, M, n2), uMj = cumul(n1, M, n2);
    const p00 = pts[0], p0N = pts[M * n2], pM0 = pts[n1], pMN = pts[n1 + M * n2];
    for (let i = 1; i < n1; i++) {
      const pi0 = pts[i], piN = pts[i + M * n2];
      for (let j = 1; j < n2; j++) {
        const p0j = pts[M * j], pMj = pts[n1 + M * j];
        const ux1 = ui0[i], uy1 = u0j[j], dx = uiN[i] - ux1, dy = uMj[j] - uy1;
        const x = (dx * uy1 + ux1) / (1 - dx * dy), y = (dy * ux1 + uy1) / (1 - dx * dy);
        const r = [0, 0, 0];
        for (let c = 0; c < 3; c++) {
          r[c] = p0j[c] * (1 - x) + pMj[c] * x + pi0[c] * (1 - y) + piN[c] * y
            - (p00[c] * (1 - x) * (1 - y) + pM0[c] * x * (1 - y) + pMN[c] * x * y + p0N[c] * (1 - x) * y);
        }
        pts[i + M * j] = r;
      }
    }
  }
  BH.tfi2 = tfi2;

  // point minimising the sum of squared distances to 3 lines (each given by 2 points)
  function minDist3Lines(lines) {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
    for (const [p, q] of lines) {
      const d = V.norm(V.sub(q, p));
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) { const m = (i === j ? 1 : 0) - d[i] * d[j]; A[i][j] += m; b[i] += m * p[j]; }
      }
    }
    return BH.solve(A, b);
  }

  // Magix3D discretiseTransfinie (3D): P(i,j,k) accessor on a grid with the 6 faces filled
  function tfi3(nI, nJ, nK, P, set) {
    // normalised cumulative distances on a face grid g(p,q), along p and along q
    const faceParams = (np, nq, g) => {
      const W = np + 1, a = new Float64Array(W * (nq + 1)), c = new Float64Array(W * (nq + 1));
      for (let q = 1; q <= nq; q++) for (let p = 1; p <= np; p++) {
        a[p + W * q] = a[p - 1 + W * q] + V.dist(g(p, q), g(p - 1, q));
        c[p + W * q] = c[p + W * (q - 1)] + V.dist(g(p, q), g(p, q - 1));
      }
      for (let q = 1; q <= nq; q++) {
        const tot = a[np + W * q];
        for (let p = 1; p <= np; p++) a[p + W * q] = tot < 1e-300 ? p / np : a[p + W * q] / tot;
      }
      for (let p = 1; p <= np; p++) {
        const tot = c[p + W * nq];
        for (let q = 1; q <= nq; q++) c[p + W * q] = tot < 1e-300 ? q / nq : c[p + W * q] / tot;
      }
      return { a, c, W };
    };
    const j0 = faceParams(nI, nK, (i, k) => P(i, 0, k)), jY = faceParams(nI, nK, (i, k) => P(i, nJ, k));
    const i0 = faceParams(nJ, nK, (j, k) => P(0, j, k)), iX = faceParams(nJ, nK, (j, k) => P(nI, j, k));
    const k0 = faceParams(nI, nJ, (i, j) => P(i, j, 0)), kZ = faceParams(nI, nJ, (i, j) => P(i, j, nK));
    for (let k = 1; k < nK; k++) for (let j = 1; j < nJ; j++) for (let i = 1; i < nI; i++) {
      const u = minDist3Lines([
        [[0, i0.a[j + i0.W * k], i0.c[j + i0.W * k]], [1, iX.a[j + iX.W * k], iX.c[j + iX.W * k]]],
        [[j0.a[i + j0.W * k], 0, j0.c[i + j0.W * k]], [jY.a[i + jY.W * k], 1, jY.c[i + jY.W * k]]],
        [[k0.a[i + k0.W * j], k0.c[i + k0.W * j], 0], [kZ.a[i + kZ.W * j], kZ.c[i + kZ.W * j], 1]]
      ]) || [i / nI, j / nJ, k / nK];
      const x = u[0], y = u[1], z = u[2], r = [0, 0, 0];
      const f = [P(0, j, k), P(nI, j, k), P(i, 0, k), P(i, nJ, k), P(i, j, 0), P(i, j, nK)];
      const e = [P(0, 0, k), P(0, nJ, k), P(nI, 0, k), P(nI, nJ, k), P(i, 0, 0), P(i, 0, nK), P(i, nJ, 0), P(i, nJ, nK), P(0, j, 0), P(nI, j, 0), P(0, j, nK), P(nI, j, nK)];
      const c = [P(0, 0, 0), P(0, 0, nK), P(0, nJ, 0), P(0, nJ, nK), P(nI, 0, 0), P(nI, 0, nK), P(nI, nJ, 0), P(nI, nJ, nK)];
      for (let d = 0; d < 3; d++) {
        r[d] = (1 - x) * f[0][d] + x * f[1][d] + (1 - y) * f[2][d] + y * f[3][d] + (1 - z) * f[4][d] + z * f[5][d]
          - (1 - x) * ((1 - y) * e[0][d] + y * e[1][d]) - x * ((1 - y) * e[2][d] + y * e[3][d])
          - (1 - y) * ((1 - z) * e[4][d] + z * e[5][d]) - y * ((1 - z) * e[6][d] + z * e[7][d])
          - (1 - z) * ((1 - x) * e[8][d] + x * e[9][d]) - z * ((1 - x) * e[10][d] + x * e[11][d])
          + (1 - x) * ((1 - y) * ((1 - z) * c[0][d] + z * c[1][d]) + y * ((1 - z) * c[2][d] + z * c[3][d]))
          + x * ((1 - y) * ((1 - z) * c[4][d] + z * c[5][d]) + y * ((1 - z) * c[6][d] + z * c[7][d]));
      }
      set(i, j, k, r);
    }
  }
  BH.tfi3 = tfi3;

  const CORNERS = [[1, 3, 4], [2, 0, 5], [3, 1, 6], [0, 2, 7], [7, 5, 0], [4, 6, 1], [5, 7, 2], [6, 4, 3]];
  function hexQuality(X, h, o) {
    let mn = Infinity;
    for (let c = 0; c < 8; c++) {
      const p = h[o + c] * 3, t = CORNERS[c];
      const e = t.map(q => { const k = h[o + q] * 3; return [X[k] - X[p], X[k + 1] - X[p + 1], X[k + 2] - X[p + 2]]; });
      const det = V.dot(V.cross(e[0], e[1]), e[2]), l = V.len(e[0]) * V.len(e[1]) * V.len(e[2]);
      const sj = l > 0 ? det / l : -1;
      if (sj < mn) mn = sj;
    }
    return mn;
  }

  BH.generateMesh = function (model, opts) {
    opts = opts || {};
    const st = model.st, D = model.derive();
    const X = [];
    const addNode = p => { X.push(p[0], p[1], p[2]); return X.length / 3 - 1; };
    const pos = n => [X[3 * n], X[3 * n + 1], X[3 * n + 2]];
    const vnode = new Map(), egrid = new Map(), fgrid = new Map();
    const getV = v => { if (!vnode.has(v)) vnode.set(v, addNode(model.vp(v))); return vnode.get(v); };

    const edgeNodes = (x, y) => {
      const k = ekey(x, y);
      if (!egrid.has(k)) {
        const a = Math.min(x, y), b = Math.max(x, y), n = model.N(k), law = st.eLaw[k];
        const pa = model.vp(a), pb = model.vp(b);
        let ts = BH.lawParams(law, n, law && law.type === 'hyp' ? model.edgeLength(k) : 0);
        if (law && law.from === b) ts = ts.map(t => 1 - t).reverse();
        const pts = model.edgeShape(pa, pb, st.eA[k], ts.slice(1, n));
        const ids = [getV(a)];
        for (const p of pts) ids.push(addNode(p));
        ids.push(getV(b));
        egrid.set(k, ids);
      }
      const ids = egrid.get(k);
      return x < y ? ids : ids.slice().reverse();
    };

    const faceGrid = fk => {
      if (fgrid.has(fk)) return fgrid.get(fk);
      const c = D.faces.get(fk).loop;
      const b0 = edgeNodes(c[0], c[1]), b1 = edgeNodes(c[3], c[2]), l0 = edgeNodes(c[0], c[3]), l1 = edgeNodes(c[1], c[2]);
      const n1 = b0.length - 1, n2 = l0.length - 1;
      if (b1.length - 1 !== n1 || l1.length - 1 !== n2) throw new Error('面 ' + fk + ' 对边段数不一致');
      const M = n1 + 1, ids = new Int32Array(M * (n2 + 1)).fill(-1), pts = new Array(M * (n2 + 1));
      for (let i = 0; i <= n1; i++) { ids[i] = b0[i]; ids[i + M * n2] = b1[i]; }
      for (let j = 0; j <= n2; j++) { ids[M * j] = l0[j]; ids[n1 + M * j] = l1[j]; }
      for (let q = 0; q < ids.length; q++) if (ids[q] >= 0) pts[q] = pos(ids[q]);
      tfi2(n1, n2, pts);
      const S = st.fA[fk] != null ? model.geom.surfaces[st.fA[fk]] : null;
      for (let j = 1; j < n2; j++) for (let i = 1; i < n1; i++) {
        const q = i + M * j;
        ids[q] = addNode(S ? BH.surfProject(S, pts[q]) : pts[q]);
      }
      const g = { c, n1, n2, ids, surf: S ? S.id : null, boundary: D.faces.get(fk).blocks.length === 1 };
      fgrid.set(fk, g);
      return g;
    };

    // accessor (i,j) on a face seen from corner A, with i running A->B and j running A->Dv
    const faceLocal = (A, B, C, Dv) => {
      const g = faceGrid(fkey([A, B, C, Dv])), M = g.n1 + 1;
      const cc = [[0, 0], [g.n1, 0], [g.n1, g.n2], [0, g.n2]];
      const pA = cc[g.c.indexOf(A)], pB = cc[g.c.indexOf(B)], pD = cc[g.c.indexOf(Dv)];
      const nAB = Math.abs(pB[0] - pA[0]) + Math.abs(pB[1] - pA[1]), nAD = Math.abs(pD[0] - pA[0]) + Math.abs(pD[1] - pA[1]);
      const si = [(pB[0] - pA[0]) / nAB, (pB[1] - pA[1]) / nAB], sj = [(pD[0] - pA[0]) / nAD, (pD[1] - pA[1]) / nAD];
      return (i, j) => g.ids[(pA[0] + i * si[0] + j * sj[0]) + M * (pA[1] + i * si[1] + j * sj[1])];
    };

    const bids = (opts.blocks && opts.blocks.length ? opts.blocks : Object.keys(st.blocks).map(Number)).slice().sort((a, b) => a - b);
    if (!bids.length) throw new Error('没有可划分的块');
    const hex = [], hexBlock = [], blockInfo = {};
    for (const bid of bids) {
      const v = st.blocks[bid].v;
      const nI = model.N(ekey(v[0], v[1])), nJ = model.N(ekey(v[0], v[3])), nK = model.N(ekey(v[0], v[4]));
      const WI = nI + 1, WJ = nJ + 1, ids = new Int32Array(WI * WJ * (nK + 1)).fill(-1);
      const at = (i, j, k) => i + WI * (j + WJ * k);
      const fl = [
        faceLocal(v[0], v[3], v[7], v[4]), faceLocal(v[1], v[2], v[6], v[5]),
        faceLocal(v[0], v[1], v[5], v[4]), faceLocal(v[3], v[2], v[6], v[7]),
        faceLocal(v[0], v[1], v[2], v[3]), faceLocal(v[4], v[5], v[6], v[7])
      ];
      for (let k = 0; k <= nK; k++) for (let j = 0; j <= nJ; j++) { ids[at(0, j, k)] = fl[0](j, k); ids[at(nI, j, k)] = fl[1](j, k); }
      for (let k = 0; k <= nK; k++) for (let i = 0; i <= nI; i++) { ids[at(i, 0, k)] = fl[2](i, k); ids[at(i, nJ, k)] = fl[3](i, k); }
      for (let j = 0; j <= nJ; j++) for (let i = 0; i <= nI; i++) { ids[at(i, j, 0)] = fl[4](i, j); ids[at(i, j, nK)] = fl[5](i, j); }
      const P = (i, j, k) => pos(ids[at(i, j, k)]);
      tfi3(nI, nJ, nK, P, (i, j, k, r) => { ids[at(i, j, k)] = addNode(r); });
      const first = hex.length / 8;
      let vol = 0;
      for (let k = 0; k < nK; k++) for (let j = 0; j < nJ; j++) for (let i = 0; i < nI; i++) {
        const h = [ids[at(i, j, k)], ids[at(i + 1, j, k)], ids[at(i + 1, j + 1, k)], ids[at(i, j + 1, k)],
          ids[at(i, j, k + 1)], ids[at(i + 1, j, k + 1)], ids[at(i + 1, j + 1, k + 1)], ids[at(i, j + 1, k + 1)]];
        const p0 = pos(h[0]);
        vol += V.dot(V.cross(V.sub(pos(h[1]), p0), V.sub(pos(h[3]), p0)), V.sub(pos(h[4]), p0));
        hex.push(...h); hexBlock.push(bid);
      }
      if (vol < 0) for (let e = first; e < hex.length / 8; e++) for (let q = 0; q < 4; q++) { const t = hex[8 * e + q]; hex[8 * e + q] = hex[8 * e + 4 + q]; hex[8 * e + 4 + q] = t; }
      blockInfo[bid] = { nI, nJ, nK, first, count: nI * nJ * nK };
    }
    const mesh = { X: new Float64Array(X), hex: new Int32Array(hex), hexBlock: new Int32Array(hexBlock), blockInfo, fgrid, egrid, vnode };
    mesh.nn = mesh.X.length / 3; mesh.ne = mesh.hex.length / 8;
    BH.updateQuality(mesh);
    model.mesh = mesh;
    return mesh;
  };

  BH.updateQuality = function (mesh) {
    const q = new Float32Array(mesh.ne);
    let mn = Infinity, sum = 0, neg = 0;
    for (let e = 0; e < mesh.ne; e++) {
      q[e] = hexQuality(mesh.X, mesh.hex, 8 * e);
      if (q[e] < mn) mn = q[e];
      if (q[e] <= 0) neg++;
      sum += q[e];
    }
    mesh.quality = q; mesh.qmin = mn; mesh.qavg = mesh.ne ? sum / mesh.ne : 0; mesh.nneg = neg;
    return mesh;
  };

  BH.qualityHistogram = function (mesh, bins) {
    bins = bins || 10;
    const h = new Array(bins).fill(0);
    let neg = 0;
    for (const q of mesh.quality) { if (q <= 0) neg++; else h[Math.min(bins - 1, Math.floor(q * bins))]++; }
    return { bins: h, neg };
  };

  // Laplacian smoothing: block-interior nodes move freely, interior nodes of boundary faces are
  // re-projected on the associated surface, vertices and edge nodes stay fixed
  BH.smoothMesh = function (model, iters) {
    const mesh = model.mesh;
    if (!mesh) throw new Error('请先生成网格');
    const nn = mesh.nn, X = mesh.X, kind = new Int8Array(nn), surf = new Int32Array(nn).fill(-1);
    for (const ids of mesh.egrid.values()) for (const n of ids) kind[n] = 2;
    const adjFace = new Map();
    for (const g of mesh.fgrid.values()) {
      if (!g.boundary) continue;
      const M = g.n1 + 1;
      for (let j = 1; j < g.n2; j++) for (let i = 1; i < g.n1; i++) {
        const n = g.ids[i + M * j];
        kind[n] = 1; surf[n] = g.surf == null ? -1 : g.surf;
        adjFace.set(n, [g.ids[i - 1 + M * j], g.ids[i + 1 + M * j], g.ids[i + M * (j - 1)], g.ids[i + M * (j + 1)]]);
      }
    }
    const adj = new Array(nn);
    for (let n = 0; n < nn; n++) if (kind[n] === 0) adj[n] = new Set();
    const HE = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let e = 0; e < mesh.ne; e++) for (const [a, b] of HE) {
      const x = mesh.hex[8 * e + a], y = mesh.hex[8 * e + b];
      if (kind[x] === 0) adj[x].add(y);
      if (kind[y] === 0) adj[y].add(x);
    }
    for (let it = 0; it < iters; it++) {
      for (let n = 0; n < nn; n++) {
        if (kind[n] === 2) continue;
        const nb = kind[n] === 1 ? adjFace.get(n) : adj[n];
        let s = [0, 0, 0], c = 0;
        for (const m of nb) { s[0] += X[3 * m]; s[1] += X[3 * m + 1]; s[2] += X[3 * m + 2]; c++; }
        if (!c) continue;
        let p = [s[0] / c, s[1] / c, s[2] / c];
        if (kind[n] === 1) {
          if (surf[n] >= 0) p = BH.surfProject(model.geom.surfaces[surf[n]], p);
          else {
            // unassociated boundary face: stay in the local tangent plane of the 4 neighbours
            const q = nb.map(m => [X[3 * m], X[3 * m + 1], X[3 * m + 2]]);
            const nr = V.norm(V.cross(V.sub(q[1], q[0]), V.sub(q[3], q[2])));
            const cur = [X[3 * n], X[3 * n + 1], X[3 * n + 2]];
            p = V.sub(p, V.mul(nr, V.dot(V.sub(p, cur), nr)));
          }
        }
        X[3 * n] = p[0]; X[3 * n + 1] = p[1]; X[3 * n + 2] = p[2];
      }
    }
    return BH.updateQuality(mesh);
  };

  // quads on the outside of the mesh (or of a subset of elements), for display
  BH.meshSkin = function (mesh, keep) {
    const HF = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const map = new Map();
    for (let e = 0; e < mesh.ne; e++) {
      if (keep && !keep(e)) continue;
      for (const f of HF) {
        const q = f.map(i => mesh.hex[8 * e + i]), k = q.slice().sort((a, b) => a - b).join('_');
        if (map.has(k)) map.delete(k); else map.set(k, { q, e });
      }
    }
    return [...map.values()];
  };

  function f16(x) {
    if (Math.abs(x) < 1e-300) x = 0;
    let s = x.toExponential(9).toUpperCase().replace('E+', 'E+').replace(/E([+-])(\d)$/, 'E$10$2');
    if (s.length > 16) s = x.toExponential(8).toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2');
    return s.padStart(16);
  }
  const f8 = v => String(v).padStart(8);

  BH.exportBDF = function (model, opts) {
    const mesh = model.mesh;
    if (!mesh) throw new Error('请先生成网格');
    opts = opts || {};
    const groups = [], pidOf = {};
    for (const bid in mesh.blockInfo) {
      const g = model.st.blocks[bid].g || '';
      if (!groups.includes(g)) groups.push(g);
      pidOf[bid] = groups.indexOf(g) + 1;
    }
    const L = [];
    L.push('$ BlockHex structured hexahedral mesh', '$ nodes=' + mesh.nn + ' hexa=' + mesh.ne, 'SOL 101', 'CEND', 'BEGIN BULK');
    groups.forEach((g, i) => {
      L.push('$ group ' + (i + 1) + ': ' + (g || '(default)'));
      L.push('PSOLID  ' + f8(i + 1) + f8(1));
    });
    L.push('MAT1    ' + f8(1) + f8(opts.E || '2.1+5') + f8('') + f8(opts.nu || '0.3') + f8(opts.rho || '7.85-9'));
    for (let n = 0; n < mesh.nn; n++) {
      L.push('GRID*   ' + String(n + 1).padStart(16) + ''.padStart(16) + f16(mesh.X[3 * n]) + f16(mesh.X[3 * n + 1]) + '*');
      L.push('*       ' + f16(mesh.X[3 * n + 2]));
    }
    for (let e = 0; e < mesh.ne; e++) {
      const h = mesh.hex, o = 8 * e;
      let s = 'CHEXA   ' + f8(e + 1) + f8(pidOf[mesh.hexBlock[e]]);
      for (let q = 0; q < 6; q++) s += f8(h[o + q] + 1);
      L.push(s + '+');
      L.push('+       ' + f8(h[o + 6] + 1) + f8(h[o + 7] + 1));
    }
    L.push('ENDDATA');
    return L.join('\n') + '\n';
  };

  BH.exportVTK = function (model) {
    const mesh = model.mesh;
    if (!mesh) throw new Error('请先生成网格');
    const L = ['# vtk DataFile Version 3.0', 'BlockHex', 'ASCII', 'DATASET UNSTRUCTURED_GRID', 'POINTS ' + mesh.nn + ' double'];
    for (let n = 0; n < mesh.nn; n++) L.push(mesh.X[3 * n] + ' ' + mesh.X[3 * n + 1] + ' ' + mesh.X[3 * n + 2]);
    L.push('CELLS ' + mesh.ne + ' ' + mesh.ne * 9);
    for (let e = 0; e < mesh.ne; e++) L.push('8 ' + Array.from(mesh.hex.subarray(8 * e, 8 * e + 8)).join(' '));
    L.push('CELL_TYPES ' + mesh.ne);
    for (let e = 0; e < mesh.ne; e++) L.push('12');
    L.push('CELL_DATA ' + mesh.ne, 'SCALARS block int 1', 'LOOKUP_TABLE default');
    for (let e = 0; e < mesh.ne; e++) L.push(String(mesh.hexBlock[e]));
    L.push('SCALARS scaled_jacobian float 1', 'LOOKUP_TABLE default');
    for (let e = 0; e < mesh.ne; e++) L.push(mesh.quality[e].toFixed(5));
    return L.join('\n') + '\n';
  };
})(typeof window !== 'undefined' ? window : globalThis);
