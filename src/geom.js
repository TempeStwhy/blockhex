(function (G) {
  'use strict';
  const BH = G.BH = G.BH || {};

  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]),
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    mean: list => { const s = [0, 0, 0]; for (const p of list) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } const n = list.length || 1; return [s[0] / n, s[1] / n, s[2] / n]; }
  };
  BH.V = V;

  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-14) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  BH.solve = solve;

  // Jacobi eigen-decomposition of a symmetric 3x3; eigenvalues ascending
  function eigSym3(m) {
    const a = m.map(r => r.slice());
    const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let sweep = 0; sweep < 60; sweep++) {
      const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
      if (off < 1e-18) break;
      for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 3; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq;
        }
      }
    }
    const order = [0, 1, 2].sort((i, j) => a[i][i] - a[j][j]);
    return { val: order.map(i => a[i][i]), vec: order.map(i => [v[0][i], v[1][i], v[2][i]]) };
  }
  BH.eigSym3 = eigSym3;

  function covariance(pts, c) {
    const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const p of pts) {
      const d = c ? V.sub(p, c) : p;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i][j] += d[i] * d[j];
    }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i][j] /= pts.length;
    return m;
  }

  function basis(n) {
    const t = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = V.norm(V.cross(n, t));
    return [u, V.cross(n, u)];
  }

  // algebraic circle fit in 2D: x^2+y^2 = 2a x + 2b y + c
  function circle2D(xy) {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
    for (const [x, y] of xy) {
      const r = [2 * x, 2 * y, 1], z = x * x + y * y;
      for (let i = 0; i < 3; i++) { b[i] += r[i] * z; for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; }
    }
    const s = solve(A, b);
    if (!s) return null;
    const r2 = s[2] + s[0] * s[0] + s[1] * s[1];
    if (!(r2 > 0)) return null;
    const r = Math.sqrt(r2);
    let err = 0;
    for (const [x, y] of xy) err = Math.max(err, Math.abs(Math.hypot(x - s[0], y - s[1]) - r));
    return { cx: s[0], cy: s[1], r, err };
  }

  function closestOnTri(p, t, o) {
    const ax = t[o], ay = t[o + 1], az = t[o + 2], bx = t[o + 3], by = t[o + 4], bz = t[o + 5], cx = t[o + 6], cy = t[o + 7], cz = t[o + 8];
    const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
    const apx = p[0] - ax, apy = p[1] - ay, apz = p[2] - az;
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) return [ax, ay, az];
    const bpx = p[0] - bx, bpy = p[1] - by, bpz = p[2] - bz;
    const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) return [bx, by, bz];
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [ax + abx * v, ay + aby * v, az + abz * v]; }
    const cpx = p[0] - cx, cpy = p[1] - cy, cpz = p[2] - cz;
    const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return [cx, cy, cz];
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [ax + acx * w, ay + acy * w, az + acz * w]; }
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
      const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
      return [bx + (cx - bx) * w, by + (cy - by) * w, bz + (cz - bz) * w];
    }
    const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
    return [ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w];
  }

  function buildBVH(tri) {
    const n = tri.length / 9, idx = new Int32Array(n), cen = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      idx[i] = i;
      for (let k = 0; k < 3; k++) cen[i * 3 + k] = (tri[i * 9 + k] + tri[i * 9 + 3 + k] + tri[i * 9 + 6 + k]) / 3;
    }
    const nodes = [];
    function rec(s, e) {
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      const cmn = [Infinity, Infinity, Infinity], cmx = [-Infinity, -Infinity, -Infinity];
      for (let i = s; i < e; i++) {
        const t = idx[i];
        for (let k = 0; k < 3; k++) {
          for (let c = 0; c < 3; c++) { const x = tri[t * 9 + c * 3 + k]; if (x < mn[k]) mn[k] = x; if (x > mx[k]) mx[k] = x; }
          const cc = cen[t * 3 + k]; if (cc < cmn[k]) cmn[k] = cc; if (cc > cmx[k]) cmx[k] = cc;
        }
      }
      const node = { mn, mx, s, e, l: -1, r: -1 };
      const id = nodes.push(node) - 1;
      if (e - s > 8) {
        let ax = 0;
        if (cmx[1] - cmn[1] > cmx[ax] - cmn[ax]) ax = 1;
        if (cmx[2] - cmn[2] > cmx[ax] - cmn[ax]) ax = 2;
        if (cmx[ax] - cmn[ax] > 0) {
          const sub = Array.from(idx.subarray(s, e)).sort((a, b) => cen[a * 3 + ax] - cen[b * 3 + ax]);
          idx.set(sub, s);
          const m = (s + e) >> 1;
          node.l = rec(s, m); node.r = rec(m, e);
        }
      }
      return id;
    }
    if (n) rec(0, n);
    return { nodes, idx, tri };
  }

  function boxDist2(p, mn, mx) {
    let d = 0;
    for (let k = 0; k < 3; k++) { const v = p[k] < mn[k] ? mn[k] - p[k] : (p[k] > mx[k] ? p[k] - mx[k] : 0); d += v * v; }
    return d;
  }

  function bvhClosest(bvh, p) {
    let best = Infinity, bp = null, bt = -1;
    if (!bvh.nodes.length) return { p: p.slice(), d: Infinity, t: -1 };
    const stack = [0];
    while (stack.length) {
      const nd = bvh.nodes[stack.pop()];
      if (boxDist2(p, nd.mn, nd.mx) >= best) continue;
      if (nd.l < 0) {
        for (let i = nd.s; i < nd.e; i++) {
          const q = closestOnTri(p, bvh.tri, bvh.idx[i] * 9);
          const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
          if (d < best) { best = d; bp = q; bt = bvh.idx[i]; }
        }
      } else {
        const a = bvh.nodes[nd.l], b = bvh.nodes[nd.r];
        if (boxDist2(p, a.mn, a.mx) < boxDist2(p, b.mn, b.mx)) { stack.push(nd.r); stack.push(nd.l); }
        else { stack.push(nd.l); stack.push(nd.r); }
      }
    }
    return { p: bp, d: Math.sqrt(best), t: bt };
  }

  // classification relies on the exact normals of the STEP tessellation; boundary vertices coming from
  // approximated intersection curves may sit slightly off the surface, hence the two-pass fits
  function fitSurface(pts, nrm, tol) {
    const median = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
    const c = V.mean(pts);
    if (!nrm || nrm.length !== pts.length) {
      const e = eigSym3(covariance(pts, c)), n = e.vec[0];
      let err = 0;
      for (const p of pts) err = Math.max(err, Math.abs(V.dot(V.sub(p, c), n)));
      return err < tol ? { type: 'plane', o: c, n } : { type: 'mesh' };
    }
    const en = eigSym3(covariance(nrm, null));
    if (en.val[1] < 1e-9) {
      const n = V.norm(en.vec[2]), d = median(pts.map(p => V.dot(p, n)));
      return { type: 'plane', o: V.mul(n, d), n };
    }
    if (en.val[0] < 1e-6 && en.val[1] > 1e-4) {
      const a = V.norm(en.vec[0]), [u, w] = basis(a);
      let xy = pts.map(p => [V.dot(p, u), V.dot(p, w)]), f = circle2D(xy);
      if (f && f.err < 2e-3 * f.r) {
        const res = xy.map(q => Math.abs(Math.hypot(q[0] - f.cx, q[1] - f.cy) - f.r)), lim = Math.max(10 * median(res), tol);
        const g = circle2D(xy.filter((q, i) => res[i] <= lim));
        if (g) f = g;
        return { type: 'cyl', o: V.add(V.mul(u, f.cx), V.mul(w, f.cy)), a, r: f.r };
      }
      return { type: 'mesh' };
    }
    // algebraic sphere: p.p = 2 c.p + d
    const sphere = list => {
      const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [0, 0, 0, 0];
      for (const p of list) {
        const q = V.sub(p, c), r = [2 * q[0], 2 * q[1], 2 * q[2], 1], z = V.dot(q, q);
        for (let i = 0; i < 4; i++) { b[i] += r[i] * z; for (let j = 0; j < 4; j++) A[i][j] += r[i] * r[j]; }
      }
      const s = solve(A, b);
      if (!s) return null;
      const r2 = s[3] + s[0] * s[0] + s[1] * s[1] + s[2] * s[2];
      return r2 > 0 ? { o: V.add(c, [s[0], s[1], s[2]]), r: Math.sqrt(r2) } : null;
    };
    let s = sphere(pts);
    if (s) {
      const res = pts.map(p => Math.abs(V.dist(p, s.o) - s.r));
      // the normals must be radial; near the poles the tessellation normals are less accurate, so some points may be a little off
      let off = 0, worst = 1;
      for (let i = 0; i < pts.length; i++) { const d = Math.abs(V.dot(V.norm(V.sub(pts[i], s.o)), nrm[i])); if (!(d >= 0.9999)) off++; if (!(d >= worst)) worst = d; }
      const radial = off <= 0.1 * pts.length && worst >= 0.99;
      if (radial && Math.max(...res) < 2e-3 * s.r) {
        const lim = Math.max(10 * median(res), tol);
        s = sphere(pts.filter((p, i) => res[i] <= lim)) || s;
        return { type: 'sphere', o: s.o, r: s.r };
      }
    }
    return { type: 'mesh' };
  }

  function fitCurve(c, tol) {
    const pts = c.pts, a = pts[0], b = pts[pts.length - 1];
    if (!c.closed) {
      const d = V.sub(b, a), L = V.len(d);
      if (L > 0) {
        const u = V.mul(d, 1 / L);
        let err = 0;
        for (const p of pts) { const q = V.sub(p, a); err = Math.max(err, V.len(V.sub(q, V.mul(u, V.dot(q, u))))); }
        if (err < tol) { c.type = 'line'; return; }
      }
    }
    if (pts.length >= 4) {
      const cen = V.mean(pts), e = eigSym3(covariance(pts, cen)), n = e.vec[0];
      let err = 0;
      for (const p of pts) err = Math.max(err, Math.abs(V.dot(V.sub(p, cen), n)));
      if (err < tol) {
        const [u, w] = basis(n);
        const f = circle2D(pts.map(p => { const q = V.sub(p, cen); return [V.dot(q, u), V.dot(q, w)]; }));
        if (f && f.err < tol) {
          c.type = 'circle';
          c.prm = { o: V.add(cen, V.add(V.mul(u, f.cx), V.mul(w, f.cy))), n, r: f.r };
          return;
        }
      }
    }
    c.type = 'poly';
  }

  // Exact geometry kernel (OpenCascade B-Rep kept by the wasm importer), set by the host once the wasm is loaded:
  //   { projectFace(id, p), projectEdge(id, p) -> nearest point [x, y, z] of the trimmed face / the edge or null, release() }
  // Magix3D projects on the B-Rep itself (GeomProjectImplementation: BRepExtrema between the point and the face).
  // Here the kernel projects on every curve (its B-Rep edges) and on the surfaces that have no analytic form, which
  // used to be projected on their tessellation. Planes, cylinders and spheres confirmed by the B-Rep keep their
  // closed-form projection, with the parameters of the B-Rep surface instead of the fitted ones; it ignores the
  // trimming of the face (the one deviation from Magix3D left).
  // Without a kernel (shapes not kept at import) everything falls back on the tessellation.
  BH.exactKernel = null;
  const ANALYTIC = { plane: 'plane', cylinder: 'cyl', sphere: 'sphere' };

  function exactEdgePoint(c, p) {
    const k = BH.exactKernel;
    let best = null, bd = Infinity;
    for (const id of c.occ) {
      const q = k.projectEdge(id, p);
      if (!q) continue;
      const d = V.dist(p, q);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  function curveSnap(c, p, approx) {
    if (c.exact && !approx && BH.exactKernel) { const q = exactEdgePoint(c, p); if (q) return q; }
    if (c.type === 'poly' && c.ana && c.ana.length) {
      // tessellated intersection curve: pull the point back onto the analytic surfaces it borders
      const eps = 1e-14 * (1 + c.length);
      if (c.ana.length === 2) {
        // Newton step towards the intersection of the two surfaces (alternating projection stalls where they are tangent)
        for (let it = 0; it < 30; it++) {
          const d1 = V.sub(BH.surfProject(c.ana[0], p), p), d2 = V.sub(BH.surfProject(c.ana[1], p), p);
          const l1 = V.len(d1), l2 = V.len(d2);
          if (l1 < eps && l2 < eps) break;
          if (l1 < eps) { p = V.add(p, d2); continue; }
          if (l2 < eps) { p = V.add(p, d1); continue; }
          const n1 = V.mul(d1, 1 / l1), n2 = V.mul(d2, 1 / l2), cs = V.dot(n1, n2), det = 1 - cs * cs;
          if (det < 1e-8) { p = V.add(p, V.mul(V.add(d1, d2), 0.5)); continue; }
          p = V.add(p, V.add(V.mul(n1, (l1 - cs * l2) / det), V.mul(n2, (l2 - cs * l1) / det)));
        }
        return p;
      }
      for (let it = 0; it < 40; it++) {
        const q = p;
        for (const s of c.ana) p = BH.surfProject(s, p);
        if (V.dist(p, q) < eps) break;
      }
      return p;
    }
    if (c.type !== 'circle') return p;
    const { o, n, r } = c.prm;
    let d = V.sub(p, o);
    d = V.sub(d, V.mul(n, V.dot(d, n)));
    const l = V.len(d);
    return l < 1e-14 ? p : V.add(o, V.mul(d, r / l));
  }

  BH.curveEval = function (c, s, approx) {
    if (c.closed) s = s - Math.floor(s); else s = Math.min(1, Math.max(0, s));
    const target = s * c.length, cum = c.cum;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= target) lo = m; else hi = m; }
    const seg = cum[hi] - cum[lo];
    return curveSnap(c.seg ? c.seg[lo] : c, V.lerp(c.pts[lo], c.pts[hi], seg > 0 ? (target - cum[lo]) / seg : 0), approx);
  };

  BH.curveProject = function (c, p) {
    let best = Infinity, bs = 0, bq = c.pts[0], bi = 0;
    for (let i = 0; i + 1 < c.pts.length; i++) {
      const a = c.pts[i], b = c.pts[i + 1], ab = V.sub(b, a), l2 = V.dot(ab, ab);
      const t = l2 > 0 ? Math.min(1, Math.max(0, V.dot(V.sub(p, a), ab) / l2)) : 0;
      const q = V.lerp(a, b, t), d = V.dist(p, q);
      if (d < best) { best = d; bq = q; bi = i; bs = (c.cum[i] + t * (c.cum[i + 1] - c.cum[i])) / c.length; }
    }
    // a composite curve snaps on the analytic shape of the source curve the segment came from
    const sc = c.seg ? c.seg[bi] : c;
    let q = curveSnap(sc, bq);
    if (sc.exact && BH.exactKernel) {
      // bq is the foot on a chord: snapped, it lands beside the true nearest point of the curve (a point already on the
      // curve would not project on itself). The B-Rep edge gives the nearest point itself.
      const e = exactEdgePoint(sc, p);
      if (e && V.dist(e, q) <= 2 * V.dist(c.pts[bi], c.pts[bi + 1])) q = e;
    }
    return { p: q, s: bs, d: V.dist(p, q) };
  };

  BH.surfClosest = function (s, p) { return bvhClosest(s.bvh, p); };

  // approx = true: stay on the tessellation where there is no analytic form (cheap; for display and for measuring lengths)
  BH.surfProject = function (s, p, approx) {
    const f = s.fit;
    if (f.type === 'plane') return V.sub(p, V.mul(f.n, V.dot(V.sub(p, f.o), f.n)));
    if (f.type === 'cyl') {
      const d = V.sub(p, f.o), h = V.dot(d, f.a), rad = V.sub(d, V.mul(f.a, h)), l = V.len(rad);
      if (l > 1e-12 * f.r) return V.add(f.o, V.add(V.mul(f.a, h), V.mul(rad, f.r / l)));
    } else if (f.type === 'sphere') {
      const d = V.sub(p, f.o), l = V.len(d);
      if (l > 1e-12 * f.r) return V.add(f.o, V.mul(d, f.r / l));
    }
    const K = approx ? null : BH.exactKernel;
    const c = bvhClosest(s.bvh, p);
    if (s.partEnd && c.t >= 0) {
      // composite surface: the nearest triangle tells which source surface is hit
      let k = 0;
      while (c.t >= s.partEnd[k]) k++;
      const hit = s.partRef[k];
      if (K) {
        // Magix3D projects on every face of a composite and keeps the nearest result. Only the source surfaces whose
        // tessellation comes about as close as the hit one can win, so only those are projected (exactly, as trimmed faces).
        const lim = c.d + s.margin, cand = s.partRef.filter(x => x === hit || (x.occ != null && hit.occ != null && bvhClosest(x.bvh, p).d <= lim));
        if (cand.length > 1) {
          let best = null, bd = Infinity;
          for (const x of cand) { const q = K.projectFace(x.occ, p), d = q ? V.dist(p, q) : Infinity; if (d < bd) { bd = d; best = q; } }
          if (best) return best;
        }
      }
      if (hit.fit.type !== 'mesh' || (K && hit.occ != null)) return BH.surfProject(hit, p, approx);
      return c.p;
    }
    if (K && s.occ != null) { const q = K.projectFace(s.occ, p); if (q) return q; }
    return c.p;
  };

  // intersections of the infinite line p + t*d with the patch of surface s (its triangles); for an
  // analytic surface each hit is then moved along the line onto the exact surface
  BH.surfLineHits = function (s, p, d) {
    d = V.norm(d);
    const t = s.tri, hits = [], scale = V.dist(s.bbox[0], s.bbox[1]) || 1;
    for (let o = 0; o < t.length; o += 9) {
      const a = [t[o], t[o + 1], t[o + 2]], e1 = [t[o + 3] - a[0], t[o + 4] - a[1], t[o + 5] - a[2]], e2 = [t[o + 6] - a[0], t[o + 7] - a[1], t[o + 8] - a[2]];
      const h = V.cross(d, e2), det = V.dot(e1, h);
      if (Math.abs(det) < 1e-14 * V.len(e1) * V.len(e2)) continue;
      const sv = V.sub(p, a), u = V.dot(sv, h) / det, q = V.cross(sv, e1), v = V.dot(d, q) / det;
      if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue;
      const tt = V.dot(e2, q) / det;
      if (!hits.some(x => Math.abs(x - tt) < 1e-6 * scale)) hits.push(tt);
    }
    const f = s.fit;
    return hits.sort((x, y) => x - y).map(tt => {
      let q = V.add(p, V.mul(d, tt));
      for (let it = 0; it < 20 && f.type !== 'mesh'; it++) {
        // signed distance to the analytic surface and its derivative along the line
        let g, dg;
        if (f.type === 'plane') { g = V.dot(V.sub(q, f.o), f.n); dg = V.dot(d, f.n); }
        else {
          let r = V.sub(q, f.o), dr = d;
          if (f.type === 'cyl') { r = V.sub(r, V.mul(f.a, V.dot(r, f.a))); dr = V.sub(d, V.mul(f.a, V.dot(d, f.a))); }
          const l = V.len(r);
          if (!(l > 0)) break;
          g = l - f.r; dg = V.dot(r, dr) / l;
        }
        if (Math.abs(dg) < 1e-9 || Math.abs(g) < 1e-14 * scale) break;
        q = V.sub(q, V.mul(d, g / dg));
      }
      return q;
    });
  };

  BH.emptyGeometry = function () {
    return { solids: [], surfaces: [], curves: [], points: [], bbox: null };
  };

  function growBox(box, p) {
    for (let k = 0; k < 3; k++) { if (p[k] < box[0][k]) box[0][k] = p[k]; if (p[k] > box[1][k]) box[1][k] = p[k]; }
  }
  const newBox = () => [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];

  // res: occt-import-js result; appended into geom
  BH.buildGeometry = function (res, fileName, geom) {
    geom = geom || BH.emptyGeometry();
    if (!geom.bbox) geom.bbox = newBox();
    for (const m of res.meshes || []) {
      const P = m.attributes.position.array, N = m.attributes.normal ? m.attributes.normal.array : null, I = m.index.array;
      const nv = P.length / 3;
      if (!nv || !I.length) continue;
      const box = newBox();
      for (let i = 0; i < nv; i++) growBox(box, [P[3 * i], P[3 * i + 1], P[3 * i + 2]]);
      const diag = V.dist(box[0], box[1]) || 1;
      const scale = Math.max(diag, V.len(box[0]), V.len(box[1]));
      const q = scale * 2e-7, tol = scale * 2e-6;
      const wmap = new Map(), wid = new Int32Array(nv), wpos = [];
      for (let i = 0; i < nv; i++) {
        const key = Math.round(P[3 * i] / q) + ',' + Math.round(P[3 * i + 1] / q) + ',' + Math.round(P[3 * i + 2] / q);
        let id = wmap.get(key);
        if (id === undefined) { id = wpos.length; wmap.set(key, id); wpos.push([P[3 * i], P[3 * i + 1], P[3 * i + 2]]); }
        wid[i] = id;
      }
      const solid = { id: geom.solids.length, name: (m.name || fileName || 'solid'), file: fileName, surfs: [], curves: [], points: [], bbox: box };
      geom.solids.push(solid);
      growBox(geom.bbox, box[0]); growBox(geom.bbox, box[1]);
      const faces = (m.brep_faces && m.brep_faces.length) ? m.brep_faces : [{ first: 0, last: I.length / 3 - 1 }];
      const edgeFaces = new Map();
      for (const bf of faces) {
        const tri = [], used = new Set(), ecount = new Map();
        for (let t = bf.first; t <= bf.last; t++) {
          const a = I[3 * t], b = I[3 * t + 1], c = I[3 * t + 2];
          const wa = wid[a], wb = wid[b], wc = wid[c];
          if (wa === wb || wb === wc || wa === wc) continue;
          for (const v of [a, b, c]) { tri.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); used.add(v); }
          for (const [x, y] of [[wa, wb], [wb, wc], [wc, wa]]) {
            const k = x < y ? x + '_' + y : y + '_' + x;
            ecount.set(k, (ecount.get(k) || 0) + 1);
          }
        }
        if (!tri.length) continue;
        const pts = [], nrm = [], sb = newBox();
        for (const v of used) {
          const p = [P[3 * v], P[3 * v + 1], P[3 * v + 2]];
          pts.push(p); growBox(sb, p);
          if (N) nrm.push(V.norm([N[3 * v], N[3 * v + 1], N[3 * v + 2]]));
        }
        const tarr = new Float64Array(tri);
        const s = {
          id: geom.surfaces.length, solid: solid.id, tri: tarr, bvh: buildBVH(tarr), bbox: sb,
          fit: fitSurface(pts, N ? nrm : null, tol), curves: [], center: V.mean(pts),
          color: bf.color || null
        };
        if (bf.shape != null && BH.exactKernel) {
          // the B-Rep says what the surface really is: a fit that the B-Rep does not confirm is dropped
          s.occ = bf.shape; s.occType = bf.type; s.occEdges = bf.edges || [];
          if (s.fit.type !== 'mesh' && ANALYTIC[bf.type] !== s.fit.type) s.fit = { type: 'mesh' };
          const q = bf.params, f = s.fit;
          if (f.type !== 'mesh' && q && q.length) {
            // a confirmed fit takes the parameters of the B-Rep surface (the fit is only as good as the tessellation),
            // in the conventions of fitSurface: same orientation, origin = the point of the plane / axis nearest to 0
            if (f.type === 'sphere') s.fit = { type: 'sphere', o: [q[0], q[1], q[2]], r: q[3] };
            else {
              let d = [q[3], q[4], q[5]];
              const o = [q[0], q[1], q[2]];
              if (V.dot(d, f.type === 'plane' ? f.n : f.a) < 0) d = V.mul(d, -1);
              s.fit = f.type === 'plane' ? { type: 'plane', o: V.mul(d, V.dot(o, d)), n: d } : { type: 'cyl', o: V.sub(o, V.mul(d, V.dot(o, d))), a: d, r: q[6] };
            }
          }
        }
        geom.surfaces.push(s); solid.surfs.push(s.id);
        for (const [k, cnt] of ecount) if (cnt === 1) { if (!edgeFaces.has(k)) edgeFaces.set(k, []); edgeFaces.get(k).push(s.id); }
      }
      // group boundary segments by adjacent-surface set, then chain them into curves
      const groups = new Map(), vGroups = new Map();
      for (const [k, fs] of edgeFaces) {
        const gk = fs.slice().sort((a, b) => a - b).join(',');
        if (!groups.has(gk)) groups.set(gk, { surfs: fs.slice(), adj: new Map(), edges: [] });
        const g = groups.get(gk), [a, b] = k.split('_').map(Number);
        g.edges.push([a, b]);
        for (const [x, y] of [[a, b], [b, a]]) {
          if (!g.adj.has(x)) g.adj.set(x, []);
          g.adj.get(x).push(y);
          if (!vGroups.has(x)) vGroups.set(x, new Set());
          vGroups.get(x).add(gk);
        }
      }
      const pointOf = new Map();
      const getPoint = w => {
        if (!pointOf.has(w)) {
          const pt = { id: geom.points.length, solid: solid.id, p: wpos[w], curves: [] };
          geom.points.push(pt); solid.points.push(pt.id); pointOf.set(w, pt);
        }
        return pointOf.get(w);
      };
      for (const [, g] of groups) {
        const isCorner = w => vGroups.get(w).size > 1 || g.adj.get(w).length !== 2;
        const done = new Set();
        const ek = (a, b) => a < b ? a + '_' + b : b + '_' + a;
        const walk = (start, next) => {
          const chain = [start, next];
          done.add(ek(start, next));
          let prev = start, cur = next;
          while (!isCorner(cur) && cur !== start) {
            const nb = g.adj.get(cur), nx = nb[0] === prev ? nb[1] : nb[0];
            if (done.has(ek(cur, nx))) break;
            done.add(ek(cur, nx));
            chain.push(nx); prev = cur; cur = nx;
          }
          return chain;
        };
        const emit = chain => {
          const closed = chain.length > 2 && chain[0] === chain[chain.length - 1];
          const pts = chain.map(w => wpos[w]), cum = [0];
          for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + V.dist(pts[i - 1], pts[i]));
          const c = { id: geom.curves.length, solid: solid.id, pts, cum, length: cum[cum.length - 1], closed, surfs: g.surfs.slice(), ends: [] };
          if (!(c.length > 0)) return;
          fitCurve(c, tol);
          c.ana = c.surfs.map(id => geom.surfaces[id]).filter(q => q.fit.type !== 'mesh');
          const ss = c.surfs.map(id => geom.surfaces[id]);
          if (BH.exactKernel && ss.every(q => q.occ != null)) {
            // B-Rep edges of this curve: among the edges common to its surfaces, those the chain actually runs on
            const common = ss[0].occEdges.filter(e => ss.every(q => q.occEdges.includes(e))), on = new Set();
            c.occ = common;
            for (let i = 0; i < pts.length; i += Math.max(1, (pts.length - 1) >> 3)) {
              let be = null, bd = Infinity;
              for (const e of common) { const q = BH.exactKernel.projectEdge(e, pts[i]), d = q ? V.dist(q, pts[i]) : Infinity; if (d < bd) { bd = d; be = e; } }
              if (be != null) on.add(be);
            }
            c.occ = [...on];
            // points are snapped on the B-Rep edges; type / prm (fitted on the tessellation, so only as good as the fit)
            // stay as the description of the shape and as the fallback
            if (c.occ.length) c.exact = true;
          }
          geom.curves.push(c); solid.curves.push(c.id);
          for (const sid of c.surfs) geom.surfaces[sid].curves.push(c.id);
          const ends = closed ? (isCorner(chain[0]) ? [chain[0]] : []) : [chain[0], chain[chain.length - 1]];
          for (const w of ends) { const pt = getPoint(w); pt.curves.push(c.id); c.ends.push(pt.id); }
        };
        for (const [w, nb] of g.adj) if (isCorner(w)) for (const x of nb) if (!done.has(ek(w, x))) emit(walk(w, x));
        for (const [a, b] of g.edges) if (!done.has(ek(a, b))) emit(walk(a, b));
      }
    }
    return geom;
  };

  // ---------- composite entities (Magix3D CommandJoinSurfaces / CommandJoinCurves) ----------
  // Magix3D destroys the joined entities (and the curves lying between two joined surfaces) and puts one composite
  // entity in their place. Here the ids are array indices that associations refer to, so the sources stay in the
  // arrays and are only flagged `dead`; every caller treats a dead entity as removed.
  function sameFit(parts, tol) {
    const f = parts[0].fit;
    if (f.type === 'mesh') return { type: 'mesh' };
    for (const s of parts) {
      const g = s.fit;
      if (g.type !== f.type) return { type: 'mesh' };
      if (f.type === 'plane') { if (Math.abs(V.dot(f.n, g.n)) < 1 - 1e-10 || Math.abs(V.dot(V.sub(g.o, f.o), f.n)) > tol) return { type: 'mesh' }; continue; }
      if (Math.abs(g.r - f.r) > tol) return { type: 'mesh' };
      let d = V.sub(g.o, f.o);
      if (f.type === 'cyl') { if (Math.abs(V.dot(f.a, g.a)) < 1 - 1e-10) return { type: 'mesh' }; d = V.sub(d, V.mul(f.a, V.dot(d, f.a))); }
      if (V.len(d) > tol) return { type: 'mesh' };
    }
    return f;
  }

  BH.joinSurfaces = function (geom, ids) {
    ids = [...new Set(ids)];
    const parts = ids.map(i => geom.surfaces[i]);
    if (parts.length < 2) throw new Error('合并几何面至少需要 2 个面');
    if (parts.some(s => !s || s.dead)) throw new Error('要合并的几何面不存在或已被合并');
    if (parts.some(s => s.solid !== parts[0].solid)) throw new Error('要合并的几何面必须属于同一个几何体');
    let n = 0;
    for (const s of parts) n += s.tri.length;
    const tri = new Float64Array(n), box = newBox(), sum = [0, 0, 0];
    let o = 0;
    for (const s of parts) {
      tri.set(s.tri, o); o += s.tri.length;
      growBox(box, s.bbox[0]); growBox(box, s.bbox[1]);
      for (let k = 0; k < 3; k++) sum[k] += s.center[k] * s.tri.length;
    }
    const id = geom.surfaces.length, solid = geom.solids[parts[0].solid], seen = new Map();
    for (const s of parts) for (const c of s.curves) seen.set(c, (seen.get(c) || 0) + 1);
    const s = {
      id, solid: solid.id, tri, bvh: buildBVH(tri), bbox: box, fit: sameFit(parts, 2e-6 * (V.dist(box[0], box[1]) || 1)),
      curves: [], center: V.mul(sum, 1 / n), color: parts[0].color, parts: ids.slice()
    };
    if (s.fit.type === 'mesh') { let e = 0; s.partRef = parts; s.partEnd = parts.map(x => (e += x.tri.length / 9)); s.margin = 1e-3 * (V.dist(solid.bbox[0], solid.bbox[1]) || 1); }
    // a curve seen once is on the border of the composite, a curve seen twice is inside it and disappears
    for (const [c, k] of seen) {
      const cv = geom.curves[c];
      if (k === 1) { s.curves.push(c); cv.surfs = cv.surfs.map(x => ids.includes(x) ? id : x); }
      else cv.dead = true;
    }
    for (const p of parts) p.dead = true;
    geom.surfaces.push(s); solid.surfs.push(id);
    return s;
  };

  BH.joinCurves = function (geom, ids) {
    ids = [...new Set(ids)];
    const parts = ids.map(i => geom.curves[i]);
    if (parts.length < 2) throw new Error('合并几何线至少需要 2 条线');
    if (parts.some(c => !c || c.dead)) throw new Error('要合并的几何线不存在或已被合并');
    if (parts.some(c => c.solid !== parts[0].solid)) throw new Error('要合并的几何线必须属于同一个几何体');
    const solid = geom.solids[parts[0].solid], tol = 1e-6 * (V.dist(solid.bbox[0], solid.bbox[1]) || 1);
    // chain the curves end to end; seg[i] is the source curve of segment i (used to snap on its analytic shape)
    let pts = parts[0].pts.slice(), seg = parts[0].pts.slice(1).map(() => parts[0]);
    const rest = parts.slice(1);
    while (rest.length) {
      const head = pts[0], tail = pts[pts.length - 1];
      let done = false;
      for (let q = 0; q < rest.length && !done; q++) {
        const c = rest[q], a = c.pts[0], b = c.pts[c.pts.length - 1], sg = c.pts.slice(1).map(() => c);
        if (V.dist(tail, a) <= tol) { pts = pts.concat(c.pts.slice(1)); seg = seg.concat(sg); }
        else if (V.dist(tail, b) <= tol) { pts = pts.concat(c.pts.slice(0, -1).reverse()); seg = seg.concat(sg); }
        else if (V.dist(head, b) <= tol) { pts = c.pts.slice(0, -1).concat(pts); seg = sg.concat(seg); }
        else if (V.dist(head, a) <= tol) { pts = c.pts.slice(1).reverse().concat(pts); seg = sg.concat(seg); }
        else continue;
        rest.splice(q, 1); done = true;
      }
      if (!done) throw new Error('要合并的几何线没有首尾相连：C' + rest.map(c => c.id).join(' C'));
    }
    const closed = pts.length > 2 && V.dist(pts[0], pts[pts.length - 1]) <= tol, cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + V.dist(pts[i - 1], pts[i]));
    const c = {
      id: geom.curves.length, solid: solid.id, pts, cum, length: cum[cum.length - 1], closed, type: 'poly', ana: [], seg,
      surfs: [...new Set(parts.flatMap(p => p.surfs))], ends: [], parts: ids.slice()
    };
    if (!closed) for (const p of geom.points) if (p.solid === solid.id && (V.dist(p.p, pts[0]) <= tol || V.dist(p.p, pts[pts.length - 1]) <= tol)) { c.ends.push(p.id); p.curves.push(c.id); }
    for (const p of parts) p.dead = true;
    for (const sid of c.surfs) geom.surfaces[sid].curves.push(c.id);
    geom.curves.push(c); solid.curves.push(c.id);
    return c;
  };

  BH.geomInternals = { closestOnTri, buildBVH, bvhClosest, fitSurface, circle2D, basis };
})(typeof window !== 'undefined' ? window : globalThis);
