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
      if (!(l > 0)) continue;
      const sj = det / l;
      if (sj < mn) mn = sj;
    }
    return mn === Infinity ? 0 : mn;
  }

  BH.generateMesh = function (model, opts) {
    opts = opts || {};
    const st = model.st, D = model.derive();
    const X = [];
    const addNode = p => { X.push(p[0], p[1], p[2]); return X.length / 3 - 1; };
    const pos = n => [X[3 * n], X[3 * n + 1], X[3 * n + 2]];
    const vnode = new Map(), egrid = new Map(), fgrid = new Map(), dgrid = new Map();
    const getV = v => { if (!vnode.has(v)) vnode.set(v, addNode(model.vp(v))); return vnode.get(v); };

    // n is only used for a collapsed edge (x === y) of a degenerate block: all its nodes are the vertex
    const edgeNodes = (x, y, n) => {
      if (x === y) return new Array(n + 1).fill(getV(x));
      // composite edge: the nodes of its chain of edges, end to end
      const path = model._path(x, y);
      if (path.length > 2) {
        let all = [];
        for (let i = 0; i + 1 < path.length; i++) all = all.concat(edgeNodes(path[i], path[i + 1]).slice(i ? 1 : 0));
        return all;
      }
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

    // grid of the face with corners c (4 vertices in loop order; a degenerate block repeats some of them)
    const faceGrid = (c, n1, n2) => {
      const loop = c.filter((v, i) => v !== c[(i + 3) % 4]), leaves = loop.length === 4 && st.tile ? st.tile[fkey(loop)] : null, real = loop.length >= 3 && !leaves;
      const key = real ? fkey(loop) : c.join('_') + ':' + n1 + ':' + n2, cache = real ? fgrid : dgrid;
      if (cache.has(key)) return cache.get(key);
      const b0 = edgeNodes(c[0], c[1], n1), b1 = edgeNodes(c[3], c[2], n1), l0 = edgeNodes(c[0], c[3], n2), l1 = edgeNodes(c[1], c[2], n2);
      if (b0.length - 1 !== n1 || b1.length - 1 !== n1 || l0.length - 1 !== n2 || l1.length - 1 !== n2) throw new Error('面 F' + loop.join('-') + ' 对边段数不一致');
      const M = n1 + 1, ids = new Int32Array(M * (n2 + 1)).fill(-1);
      for (let i = 0; i <= n1; i++) { ids[i] = b0[i]; ids[i + M * n2] = b1[i]; }
      for (let j = 0; j <= n2; j++) { ids[M * j] = l0[j]; ids[n1 + M * j] = l1[j]; }
      let S = null;
      if (leaves) {
        // composite face: place every face that paves it in the (i, j) grid, starting from the sides, and copy its nodes
        const P = new Map();
        for (const [x, y, o, u] of [[c[0], c[1], [0, 0], [1, 0]], [c[1], c[2], [n1, 0], [0, 1]], [c[3], c[2], [0, n2], [1, 0]], [c[0], c[3], [0, 0], [0, 1]]]) {
          const path = model._path(x, y);
          let s = 0;
          path.forEach((v, i) => { if (i) s += model.N(ekey(path[i - 1], v)); P.set(v, [o[0] + u[0] * s, o[1] + u[1] * s]); });
        }
        const side = new Set(model._path(c[0], c[1]));
        let same = true;
        for (const lf of leaves) { const i = lf.indexOf(c[0]); if (i >= 0) same = side.has(lf[(i + 1) % 4]); }
        let todo = leaves.map(lf => same ? lf : [lf[0], lf[3], lf[2], lf[1]]), before = -1;
        while (todo.length && todo.length !== before) {
          before = todo.length;
          todo = todo.filter(lf => {
            for (let i = 0; i < 4; i++) {
              const p = lf[i], q = lf[(i + 1) % 4], r = lf[(i + 2) % 4], sv = lf[(i + 3) % 4];
              if (!P.has(p) || (!P.has(q) && !P.has(sv))) continue;
              const pp = P.get(p), npq = model.N(ekey(p, q)), nps = model.N(ekey(p, sv));
              let u;
              if (P.has(q)) { const pq = P.get(q); u = [(pq[0] - pp[0]) / npq, (pq[1] - pp[1]) / npq]; }
              else { const ps = P.get(sv); u = [(ps[1] - pp[1]) / nps, -(ps[0] - pp[0]) / nps]; }
              const w = [-u[1], u[0]];
              P.set(q, [pp[0] + u[0] * npq, pp[1] + u[1] * npq]); P.set(sv, [pp[0] + w[0] * nps, pp[1] + w[1] * nps]);
              P.set(r, [pp[0] + u[0] * npq + w[0] * nps, pp[1] + u[1] * npq + w[1] * nps]);
              const acc = faceLocal(p, q, r, sv, npq, nps);
              for (let jj = 0; jj <= nps; jj++) for (let ii = 0; ii <= npq; ii++) {
                const gi = Math.round(pp[0] + u[0] * ii + w[0] * jj), gj = Math.round(pp[1] + u[1] * ii + w[1] * jj);
                if (gi < 0 || gi > n1 || gj < 0 || gj > n2) throw new Error('复合面 F' + loop.join('-') + ' 上各片的段数拼不成规则网格');
                ids[gi + M * gj] = acc(ii, jj);
              }
              return false;
            }
            return true;
          });
        }
        if (todo.length || ids.includes(-1)) throw new Error('复合面 F' + loop.join('-') + ' 上各片的段数拼不成规则网格');
      } else if (!real) {
        // collapsed to an edge or to a point: the inside repeats the nodes of that edge
        for (let j = 1; j < n2; j++) for (let i = 1; i < n1; i++) ids[i + M * j] = c[0] === c[1] ? l0[j] : b0[i];
      } else {
        const pts = new Array(ids.length);
        for (let q = 0; q < ids.length; q++) if (ids[q] >= 0) pts[q] = pos(ids[q]);
        tfi2(n1, n2, pts);
        S = st.fA[key] != null ? model.geom.surfaces[st.fA[key]] : null;
        for (let j = 1; j < n2; j++) for (let i = 1; i < n1; i++) {
          const q = i + M * j;
          ids[q] = addNode(S ? BH.surfProject(S, pts[q]) : pts[q]);
        }
      }
      const F = real ? D.faces.get(key) : null;
      const g = { c: c.slice(), n1, n2, ids, surf: S ? S.id : null, boundary: !!F && F.blocks.length === 1 };
      cache.set(key, g);
      return g;
    };

    // accessor (i,j) on a face seen from corner A, with i running A->B and j running A->Dv
    const faceLocal = (A, B, C, Dv, nAB, nAD) => {
      const want = [A, B, C, Dv], g = faceGrid(want, nAB, nAD), M = g.n1 + 1;
      const cc = [[0, 0], [g.n1, 0], [g.n1, g.n2], [0, g.n2]];
      // the grid may come from another block: find which of the 8 placements of the loop matches
      for (let s = 0; s < 4; s++) for (const dir of [1, 3]) {
        if (![0, 1, 2, 3].every(q => g.c[(s + dir * q) % 4] === want[q])) continue;
        const pA = cc[s], pB = cc[(s + dir) % 4], pD = cc[(s + 3 * dir) % 4];
        const mAB = Math.abs(pB[0] - pA[0]) + Math.abs(pB[1] - pA[1]), mAD = Math.abs(pD[0] - pA[0]) + Math.abs(pD[1] - pA[1]);
        if (mAB !== nAB || mAD !== nAD) continue;
        const si = [(pB[0] - pA[0]) / mAB, (pB[1] - pA[1]) / mAB], sj = [(pD[0] - pA[0]) / mAD, (pD[1] - pA[1]) / mAD];
        return (i, j) => g.ids[(pA[0] + i * si[0] + j * sj[0]) + M * (pA[1] + i * si[1] + j * sj[1])];
      }
      throw new Error('面 F' + [...new Set(want)].join('-') + ' 两侧的段数或顶点对应不一致');
    };

    const only = opts.blocks && opts.blocks.length;
    const bids = (only ? opts.blocks : Object.keys(st.blocks).map(Number)).slice().sort((a, b) => a - b);
    const hex = [], hexBlock = [], blockInfo = {};
    for (const bid of bids) {
      const v = st.blocks[bid].v, [fI, fJ, fK] = model.blockN(bid);
      // Magix3D unrefine: the block only takes every r-th node of its faces along a direction (semi-conformal mesh)
      const r = st.blocks[bid].r || [1, 1, 1], nI = fI / r[0], nJ = fJ / r[1], nK = fK / r[2];
      if (nI % 1 || nJ % 1 || nK % 1) throw new Error('块 B' + bid + ' 的段数 ' + [fI, fJ, fK].join('×') + ' 不能被反细化系数 ' + r.join('×') + ' 整除');
      const WI = nI + 1, WJ = nJ + 1, ids = new Int32Array(WI * WJ * (nK + 1)).fill(-1);
      const at = (i, j, k) => i + WI * (j + WJ * k);
      const fl = [
        faceLocal(v[0], v[3], v[7], v[4], fJ, fK), faceLocal(v[1], v[2], v[6], v[5], fJ, fK),
        faceLocal(v[0], v[1], v[5], v[4], fI, fK), faceLocal(v[3], v[2], v[6], v[7], fI, fK),
        faceLocal(v[0], v[1], v[2], v[3], fI, fJ), faceLocal(v[4], v[5], v[6], v[7], fI, fJ)
      ];
      for (let k = 0; k <= nK; k++) for (let j = 0; j <= nJ; j++) { ids[at(0, j, k)] = fl[0](j * r[1], k * r[2]); ids[at(nI, j, k)] = fl[1](j * r[1], k * r[2]); }
      for (let k = 0; k <= nK; k++) for (let i = 0; i <= nI; i++) { ids[at(i, 0, k)] = fl[2](i * r[0], k * r[2]); ids[at(i, nJ, k)] = fl[3](i * r[0], k * r[2]); }
      for (let j = 0; j <= nJ; j++) for (let i = 0; i <= nI; i++) { ids[at(i, j, 0)] = fl[4](i * r[0], j * r[1]); ids[at(i, j, nK)] = fl[5](i * r[0], j * r[1]); }
      const P = (i, j, k) => pos(ids[at(i, j, k)]);
      tfi3(nI, nJ, nK, P, (i, j, k, q) => { ids[at(i, j, k)] = addNode(q); });
      const first = hex.length / 8;
      let vol = 0;
      for (let k = 0; k < nK; k++) for (let j = 0; j < nJ; j++) for (let i = 0; i < nI; i++) {
        const h = [ids[at(i, j, k)], ids[at(i + 1, j, k)], ids[at(i + 1, j + 1, k)], ids[at(i, j + 1, k)],
          ids[at(i, j, k + 1)], ids[at(i + 1, j, k + 1)], ids[at(i + 1, j + 1, k + 1)], ids[at(i, j + 1, k + 1)]];
        const c0 = V.mul(V.add(V.add(pos(h[0]), pos(h[1])), V.add(pos(h[2]), pos(h[3]))), 0.25), c1 = V.mul(V.add(V.add(pos(h[4]), pos(h[5])), V.add(pos(h[6]), pos(h[7]))), 0.25);
        vol += V.dot(V.cross(V.sub(pos(h[2]), pos(h[0])), V.sub(pos(h[3]), pos(h[1]))), V.sub(c1, c0));
        hex.push(...h); hexBlock.push(bid);
      }
      if (vol < 0) for (let e = first; e < hex.length / 8; e++) for (let q = 0; q < 4; q++) { const t = hex[8 * e + q]; hex[8 * e + q] = hex[8 * e + 4 + q]; hex[8 * e + 4 + q] = t; }
      blockInfo[bid] = { nI, nJ, nK, first, count: nI * nJ * nK };
    }
    // 2D faces that belong to no block are meshed with quadrangles
    const quad = [], quadFace = [];
    if (!only) for (const id in st.f2 || {}) {
      const f = st.f2[id];
      const F0 = D.faces.get(fkey(f.v));
      if (F0 && F0.blocks.length) continue;
      const g = faceGrid(f.v, model.N(ekey(f.v[0], f.v[1])), model.N(ekey(f.v[0], f.v[3]))), M = g.n1 + 1;
      for (let j = 0; j < g.n2; j++) for (let i = 0; i < g.n1; i++) { quad.push(g.ids[i + M * j], g.ids[i + 1 + M * j], g.ids[i + 1 + M * (j + 1)], g.ids[i + M * (j + 1)]); quadFace.push(+id); }
    }
    if (!hex.length && !quad.length) throw new Error('没有可划分的块');
    const mesh = { X: new Float64Array(X), hex: new Int32Array(hex), hexBlock: new Int32Array(hexBlock), blockInfo, fgrid, egrid, vnode,
      quad: new Int32Array(quad), quadFace: new Int32Array(quadFace) };
    mesh.nn = mesh.X.length / 3; mesh.ne = mesh.hex.length / 8; mesh.nq = mesh.quad.length / 4;
    BH.updateQuality(mesh);
    model.mesh = mesh;
    return mesh;
  };

  // an element of a degenerate block has repeated nodes: prism (6 nodes) or pyramid (5 nodes).
  // returns {type:'hex'|'penta'|'pyr', n:[node ids]} in Nastran order, or null for an unsupported shape
  const OPP = [[[0, 1, 2, 3], [4, 5, 6, 7]], [[0, 1, 5, 4], [3, 2, 6, 7]], [[0, 3, 7, 4], [1, 2, 6, 5]]];
  BH.elemShape = function (mesh, e) {
    const h = Array.from(mesh.hex.subarray(8 * e, 8 * e + 8)), nd = new Set(h).size, X = mesh.X;
    if (nd === 8) return { type: 'hex', n: h };
    const P = n => [X[3 * n], X[3 * n + 1], X[3 * n + 2]];
    for (const [fa, fb] of OPP) for (const [A, B] of [[fa, fb], [fb, fa]]) {
      const a = A.map(i => h[i]), b = B.map(i => h[i]), keep = a.map((x, i) => x !== a[(i + 3) % 4]), na = keep.filter(Boolean).length;
      if (nd === 6 && na === 3 && new Set(b).size === 3 && b.every((x, i) => (x !== b[(i + 3) % 4]) === keep[i])) {
        let t0 = a.filter((x, i) => keep[i]), t1 = b.filter((x, i) => keep[i]);
        if (V.dot(V.cross(V.sub(P(t0[1]), P(t0[0])), V.sub(P(t0[2]), P(t0[0]))), V.sub(P(t1[0]), P(t0[0]))) < 0) { t0 = [t0[0], t0[2], t0[1]]; t1 = [t1[0], t1[2], t1[1]]; }
        return { type: 'penta', n: t0.concat(t1) };
      }
      if (nd === 5 && new Set(a).size === 4 && new Set(b).size === 1) {
        let q = a;
        if (V.dot(V.cross(V.sub(P(q[1]), P(q[0])), V.sub(P(q[3]), P(q[0]))), V.sub(P(b[0]), P(q[0]))) < 0) q = [q[0], q[3], q[2], q[1]];
        return { type: 'pyr', n: q.concat([b[0]]) };
      }
    }
    return null;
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
        if (new Set(q).size < 3) continue;
        if (map.has(k)) map.delete(k); else map.set(k, { q, e });
      }
    }
    const out = [...map.values()];
    if (!keep) for (let i = 0; i < (mesh.nq || 0); i++) out.push({ q: Array.from(mesh.quad.subarray(4 * i, 4 * i + 4)), e: -1 });
    return out;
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
    const groups = [], pidOf = {}, st = model.st;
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

  BH.exportVTK = function (model) {
    const mesh = model.mesh;
    if (!mesh) throw new Error('请先生成网格');
    const L = ['# vtk DataFile Version 3.0', 'BlockHex', 'ASCII', 'DATASET UNSTRUCTURED_GRID', 'POINTS ' + mesh.nn + ' double'];
    for (let n = 0; n < mesh.nn; n++) L.push(mesh.X[3 * n] + ' ' + mesh.X[3 * n + 1] + ' ' + mesh.X[3 * n + 2]);
    // VTK wedges list their first triangle the other way round than Nastran CPENTA
    const els = [];
    for (let e = 0; e < mesh.ne; e++) {
      const sh = BH.elemShape(mesh, e) || { type: 'hex', n: Array.from(mesh.hex.subarray(8 * e, 8 * e + 8)) };
      els.push(sh.type === 'penta' ? { t: 13, n: [sh.n[0], sh.n[2], sh.n[1], sh.n[3], sh.n[5], sh.n[4]] } : { t: sh.type === 'pyr' ? 14 : 12, n: sh.n });
    }
    L.push('CELLS ' + mesh.ne + ' ' + els.reduce((a, x) => a + x.n.length + 1, 0));
    for (const x of els) L.push(x.n.length + ' ' + x.n.join(' '));
    L.push('CELL_TYPES ' + mesh.ne);
    for (const x of els) L.push(String(x.t));
    L.push('CELL_DATA ' + mesh.ne, 'SCALARS block int 1', 'LOOKUP_TABLE default');
    for (let e = 0; e < mesh.ne; e++) L.push(String(mesh.hexBlock[e]));
    L.push('SCALARS scaled_jacobian float 1', 'LOOKUP_TABLE default');
    for (let e = 0; e < mesh.ne; e++) L.push(mesh.quality[e].toFixed(5));
    return L.join('\n') + '\n';
  };
})(typeof window !== 'undefined' ? window : globalThis);
