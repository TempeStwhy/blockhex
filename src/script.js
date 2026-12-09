(function (G) {
  'use strict';
  const BH = G.BH, V = BH.V, ekey = BH.ekey, fkey = BH.fkey, parseKey = BH.parseKey;

  BH.SCRIPT_HELP = [
    '脚本是 JavaScript，可用 await；实体用名字引用：',
    '  顶点 N3  边 E1-2  块面 F1-2-3-4  块 B1  几何点 P0  几何线 C0  几何面 S6  几何体 V0',
    '',
    '【查找，返回名字】',
    '  bh.vertexAt(p) bh.edgeAt(p) bh.faceAt(p) bh.blockAt(p)      离点 p=[x,y,z] 最近的实体',
    '  bh.edgeBetween(N1,N2)   两个顶点之间的边',
    '  bh.vertices(f) bh.edges(f) bh.faces(f) bh.boundaryFaces(f) bh.blocks(f)   f(中心点, 信息) 返回 true 的实体',
    '  bh.surfaces({type:"cyl",axis:"z",r:0.2}) bh.curves({type:"circle",closed:true}) bh.points() bh.solids()',
    '  bh.surfaceAt(p) bh.curveAt(p) bh.pointAt(p) bh.surfaceInfo(S) bh.curveInfo(C) bh.closestOn(S或C,p) → {p,d} bh.curvePoint(C,s)',
    '  bh.pos(N) bh.center(实体) bh.bbox(V?) bh.assoc(实体) bh.describe() bh.counts()',
    '【几何】 await bh.importStep(文件名,{deflection}) bh.reset() bh.clearGeometry()',
    '         bh.joinSurfaces([S]) bh.joinCurves([C])   把碎面 / 首尾相连的碎线合并成一个几何面 / 线，返回新名字',
    '【建块】 bh.blockOnSolid(V?) bh.block(min,max,组名?) bh.blockFromVertices([8个N]) bh.extrude(F,距离,层数)',
    '【切分】 bh.split(E,比例,起点N?) bh.splitAt(E,p) bh.ogrid([B],[排除F],比例,层数)',
    '【删改】 bh.deleteBlocks([B]) bh.mergeVertices(保留N,并入N) bh.glue(容差,[N]?) bh.setGroup([B],组名)',
    '【顶点】 bh.moveVertex(N,p,投影?) bh.setCoord([N],{x,y,z}) bh.align([N],N1,N2) bh.project([N]?)',
    '【变换】 bh.translate([dx,dy,dz],[B或N]?) bh.rotate("z",角度,…) bh.scale(k,…) bh.mirror("x",…)',
    '【关联】 bh.associate([N/E/F],目标P/C/S,移动=true) bh.unassociate([…])',
    '         bh.autoAssociate(容差,移动) bh.autoAssocVertices(容差,[N]?,移动) bh.autoAssocEdges([E]?) bh.autoAssocFaces([F]?)',
    '【离散】 bh.setDefaultN(n) bh.setN([E],n) bh.setSize(尺寸,[E]?)',
    '         bh.setLaw([E],{type:"uni|geo|bigeo|hyp|beta",r,r2,s1,s2,beta},{parallel:true,from:N}) bh.reverseLaw([E])',
    '【网格】 bh.mesh([B]?) bh.smooth(迭代) bh.clearMesh() bh.meshStats() bh.surfaceDeviation()',
    '【导出】 bh.exportBDF(文件名,{E,nu,rho}) bh.exportVTK(文件名)',
    '【其他】 bh.undo() bh.redo() bh.print(…) bh.assert(条件,说明)'
  ].join('\n');

  // host: { loadGeometry(name, opts) async, download(name, text), print(text), reset(), changed() }
  BH.createScriptAPI = function (model, host) {
    host = host || {};
    const rec = [], bh = { recorded: rec };
    let depth = 0;
    const fmtArg = a => a === undefined ? 'undefined' : JSON.stringify(a);
    function push(line) { rec.push(line); if (host.changed) host.changed(); }
    function def(name, fn, isAsync) {
      bh[name] = function (...args) {
        const done = v => {
          if (depth === 0) {
            const a = args.slice();
            while (a.length && a[a.length - 1] === undefined) a.pop();
            const line = (isAsync ? 'await ' : '') + 'bh.' + name + '(' + a.map(fmtArg).join(', ') + ');';
            if (name === 'reset') rec.length = 0;
            push(line);
            if (host.step) host.step(line, name);
          }
          return v;
        };
        depth++;
        let r;
        try { r = fn(...args); } finally { depth--; }
        return r && typeof r.then === 'function' ? r.then(done) : done(r);
      };
    }
    bh.note = text => push('// ' + text);
    bh.setRecorded = lines => { rec.length = 0; lines.forEach(l => rec.push(l)); if (host.changed) host.changed(); };
    bh.clearRecorded = () => { rec.length = 0; if (host.changed) host.changed(); };

    // ---------- names ----------
    const list = x => x == null ? [] : (Array.isArray(x) ? x : [x]);
    const vName = id => 'N' + id, bName = id => 'B' + id;
    const eName = k => 'E' + k.replace(/_/g, '-'), fName = k => 'F' + k.replace(/_/g, '-');
    const bad = (x, what) => new Error('找不到' + what + '：' + x);
    function vId(x) {
      const id = typeof x === 'number' ? x : (/^N\d+$/.test(String(x)) ? +String(x).slice(1) : NaN);
      if (!model.st.verts[id]) throw bad(x, '顶点');
      return id;
    }
    function bId(x) {
      const id = typeof x === 'number' ? x : (/^B\d+$/.test(String(x)) ? +String(x).slice(1) : NaN);
      if (!model.st.blocks[id]) throw bad(x, '块');
      return id;
    }
    function eKey(x) {
      const s = String(x);
      if (!/^E\d+-\d+$/.test(s)) throw bad(x, '边');
      const n = s.slice(1).split('-').map(Number), k = ekey(n[0], n[1]);
      if (!model.derive().edges.has(k)) throw bad(x, '边');
      return k;
    }
    function fKey(x) {
      const s = String(x);
      if (!/^F\d+(-\d+){3}$/.test(s)) throw bad(x, '块面');
      const k = fkey(s.slice(1).split('-').map(Number));
      if (!model.derive().faces.has(k)) throw bad(x, '块面');
      return k;
    }
    function gRef(x) {
      const s = String(x), m = /^([PCS])(\d+)$/.exec(s);
      if (!m) throw bad(x, '几何点/线/面');
      const arr = { P: model.geom.points, C: model.geom.curves, S: model.geom.surfaces }[m[1]];
      if (!arr[+m[2]]) throw bad(x, '几何实体');
      if (arr[+m[2]].dead) throw new Error(s + ' 已被合并到别的几何实体里');
      return { t: m[1], id: +m[2] };
    }
    function solidId(x) {
      const id = typeof x === 'number' ? x : (/^V\d+$/.test(String(x)) ? +String(x).slice(1) : NaN);
      if (!model.geom.solids[id]) throw bad(x, '几何体');
      return id;
    }
    function topoSel(ents) {
      const s = { verts: [], edges: [], faces: [], blocks: [] };
      for (const e of list(ents)) {
        const c = typeof e === 'number' ? 'N' : String(e)[0];
        if (c === 'N') s.verts.push(vId(e)); else if (c === 'E') s.edges.push(eKey(e));
        else if (c === 'F') s.faces.push(fKey(e)); else if (c === 'B') s.blocks.push(bId(e));
        else throw bad(e, '拓扑实体');
      }
      return s;
    }
    const vidsOf = ents => { const s = topoSel(ents); return s.blocks.length ? model.blockVerts(s.blocks).concat(s.verts) : s.verts; };
    const vp = id => model.st.verts[id].p;
    const fCenter = k => V.mean(model.derive().faces.get(k).loop.map(vp));
    const bCenter = id => V.mean(model.st.blocks[id].v.map(vp));
    const eMid = k => { const pl = model.edgePolyline(k, 2); return pl[pl.length >> 1]; };

    function oneStep(fn) {
      const snap = JSON.stringify(model.st), mesh0 = model.mesh, n0 = model.undoStack.length;
      try {
        const r = fn();
        if (model.undoStack.length > n0) { model.undoStack.length = n0; model.undoStack.push({ st: snap, mesh: mesh0 }); }
        return r;
      } catch (e) {
        model.st = JSON.parse(snap); model._d = null; model.mesh = mesh0; model.undoStack.length = n0;
        throw e;
      }
    }

    // ---------- queries (not recorded) ----------
    function nearest(items, p, what) {
      let best = null, bd = Infinity;
      for (const [name, d] of items) if (d < bd) { bd = d; best = name; }
      if (best == null) throw new Error('没有可选的' + what);
      return best;
    }
    function segDist(p, a, b) {
      const ab = V.sub(b, a), l2 = V.dot(ab, ab), t = l2 > 0 ? Math.min(1, Math.max(0, V.dot(V.sub(p, a), ab) / l2)) : 0;
      return V.dist(p, V.lerp(a, b, t));
    }
    bh.vertexAt = p => nearest(Object.keys(model.st.verts).map(id => [vName(id), V.dist(vp(id), p)]), p, '顶点');
    bh.edgeAt = p => nearest([...model.derive().edges.keys()].map(k => {
      const pl = model.edgePolyline(k, 16);
      let d = Infinity;
      for (let i = 0; i + 1 < pl.length; i++) d = Math.min(d, segDist(p, pl[i], pl[i + 1]));
      return [eName(k), d];
    }), p, '边');
    bh.faceAt = p => nearest([...model.derive().faces.keys()].map(k => [fName(k), V.dist(fCenter(k), p)]), p, '块面');
    bh.edgeBetween = (a, b) => { const k = ekey(vId(a), vId(b)); if (!model.derive().edges.has(k)) throw new Error('这两个顶点之间没有边：' + a + ' ' + b); return eName(k); };
    bh.blockAt = p => nearest(Object.keys(model.st.blocks).map(id => [bName(id), V.dist(bCenter(id), p)]), p, '块');
    bh.vertices = f => Object.keys(model.st.verts).filter(id => !f || f(vp(id).slice(), { name: vName(id), assoc: bh.assoc(vName(id)) })).map(vName);
    bh.edges = f => [...model.derive().edges.values()].filter(e => !f || f(eMid(e.key), { name: eName(e.key), a: vp(e.a).slice(), b: vp(e.b).slice(), n: model.N(e.key), blocks: e.blocks.map(bName) })).map(e => eName(e.key));
    const faceList = (f, onlyBoundary) => [...model.derive().faces.values()].filter(x => (!onlyBoundary || x.blocks.length === 1) &&
      (!f || f(fCenter(x.key), { name: fName(x.key), boundary: x.blocks.length === 1, blocks: x.blocks.map(bName), verts: x.loop.map(vName) }))).map(x => fName(x.key));
    bh.faces = f => faceList(f, false);
    bh.boundaryFaces = f => faceList(f, true);
    bh.blocks = f => Object.keys(model.st.blocks).filter(id => !f || f(bCenter(id), { name: bName(id), group: model.st.blocks[id].g, verts: model.st.blocks[id].v.map(vName) })).map(bName);

    const live = x => !x.dead;
    const AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    const axisVec = a => typeof a === 'string' ? AX[a.toLowerCase()] : V.norm(a);
    const close = (a, b) => Math.abs(a - b) <= 1e-3 * Math.max(Math.abs(a), Math.abs(b), 1e-30);
    function surfInfo(s) {
      const f = s.fit;
      return { name: 'S' + s.id, type: f.type, r: f.r, axis: f.a || f.n, origin: f.o, center: s.center.slice(), bbox: s.bbox, solid: 'V' + s.solid,
        curves: s.curves.filter(c => !model.geom.curves[c].dead).map(c => 'C' + c), parts: (s.parts || []).map(p => 'S' + p) };
    }
    function curveInfo(c) {
      return { name: 'C' + c.id, type: c.type, closed: c.closed, length: c.length, r: c.prm ? c.prm.r : undefined, center: V.mean(c.pts),
        surfaces: c.surfs.map(s => 'S' + s), ends: c.ends.map(p => 'P' + p), solid: 'V' + c.solid, parts: (c.parts || []).map(p => 'C' + p) };
    }
    function match(info, flt) {
      if (!flt) return true;
      if (typeof flt === 'function') return !!flt(info);
      if (flt.type && info.type !== flt.type) return false;
      if (flt.r != null && !(info.r != null && close(info.r, flt.r))) return false;
      if (flt.closed != null && info.closed !== flt.closed) return false;
      if (flt.axis && !(info.axis && Math.abs(V.dot(V.norm(info.axis), axisVec(flt.axis))) > 0.999)) return false;
      return true;
    }
    bh.surfaces = flt => model.geom.surfaces.filter(live).map(surfInfo).filter(i => match(i, flt)).map(i => i.name);
    bh.curves = flt => model.geom.curves.filter(live).map(curveInfo).filter(i => match(i, flt)).map(i => i.name);
    bh.points = f => model.geom.points.filter(p => !f || f(p.p.slice())).map(p => 'P' + p.id);
    bh.solids = () => model.geom.solids.map(s => 'V' + s.id);
    bh.surfaceInfo = x => surfInfo(model.geom.surfaces[gRef(x).id]);
    bh.curveInfo = x => curveInfo(model.geom.curves[gRef(x).id]);
    bh.surfaceAt = p => nearest(model.geom.surfaces.filter(live).map(s => ['S' + s.id, BH.surfClosest(s, p).d]), p, '几何面');
    bh.curveAt = p => nearest(model.geom.curves.filter(live).map(c => ['C' + c.id, BH.curveProject(c, p).d]), p, '几何线');
    // nearest point of a geometric surface or curve (the same projection the associations use)
    bh.closestOn = (x, p) => {
      const r = gRef(x);
      if (r.t === 'P') throw new Error('closestOn 需要几何面或几何线');
      const q = r.t === 'S' ? BH.surfProject(model.geom.surfaces[r.id], p) : BH.curveProject(model.geom.curves[r.id], p).p;
      return { p: q, d: V.dist(p, q) };
    };
    // point of a geometric curve at the fraction s (0..1) of its length
    bh.curvePoint = (x, s) => { const r = gRef(x); if (r.t !== 'C') throw bad(x, '几何线'); return BH.curveEval(model.geom.curves[r.id], s); };
    bh.pointAt = p => nearest(model.geom.points.map(q => ['P' + q.id, V.dist(q.p, p)]), p, '几何点');
    bh.pos = x => { const c = String(x)[0]; return c === 'P' ? model.geom.points[gRef(x).id].p.slice() : vp(vId(x)).slice(); };
    bh.center = x => {
      const c = typeof x === 'number' ? 'N' : String(x)[0];
      if (c === 'N' || c === 'P') return bh.pos(x);
      if (c === 'E') return eMid(eKey(x));
      if (c === 'F') return fCenter(fKey(x));
      if (c === 'B') return bCenter(bId(x));
      if (c === 'S') return model.geom.surfaces[gRef(x).id].center.slice();
      if (c === 'C') return V.mean(model.geom.curves[gRef(x).id].pts);
      throw bad(x, '实体');
    };
    bh.bbox = x => {
      const b = x == null ? model.geom.bbox : model.geom.solids[solidId(x)].bbox;
      if (!b) throw new Error('没有几何');
      return { min: b[0].slice(), max: b[1].slice() };
    };
    bh.assoc = x => {
      const c = typeof x === 'number' ? 'N' : String(x)[0], st = model.st;
      const a = c === 'N' ? st.verts[vId(x)].a : c === 'E' ? st.eA[eKey(x)] : null;
      if (c === 'F') { const s = st.fA[fKey(x)]; return s != null ? 'S' + s : null; }
      return a ? a.t + a.id : null;
    };
    bh.counts = () => ({
      solids: model.geom.solids.length, surfaces: model.geom.surfaces.length, curves: model.geom.curves.length, points: model.geom.points.length,
      blocks: Object.keys(model.st.blocks).length, vertices: Object.keys(model.st.verts).length
    });
    const f4 = x => +(+x).toPrecision(6);
    const p4 = p => '(' + p.map(f4).join(', ') + ')';
    bh.describe = () => {
      const L = [], g = model.geom;
      g.solids.forEach(s => L.push('V' + s.id + ' ' + s.file + ' 范围 ' + p4(s.bbox[0]) + ' ~ ' + p4(s.bbox[1])));
      g.surfaces.filter(live).map(surfInfo).forEach(i => L.push(i.name + ' ' + i.type + (i.r ? ' r=' + f4(i.r) : '') + (i.axis ? ' 轴/法向 ' + p4(i.axis) : '') + ' 中心 ' + p4(i.center) + (i.parts.length ? ' 由 ' + i.parts.join(',') + ' 合并' : '')));
      g.curves.filter(live).map(curveInfo).forEach(i => L.push(i.name + ' ' + i.type + (i.closed ? ' 闭合' : '') + (i.r ? ' r=' + f4(i.r) : '') + ' 长 ' + f4(i.length) + ' 邻面 ' + i.surfaces.join(',') + ' 中心 ' + p4(i.center) + (i.parts.length ? ' 由 ' + i.parts.join(',') + ' 合并' : '')));
      g.points.forEach(p => L.push('P' + p.id + ' ' + p4(p.p)));
      return L.join('\n');
    };
    function statsOf(mesh) {
      return { nodes: mesh.nn, hexa: mesh.ne, qmin: mesh.qmin, qavg: mesh.qavg, negative: mesh.nneg, blocks: Object.keys(mesh.blockInfo).length };
    }
    bh.meshStats = () => { if (!model.mesh) throw new Error('请先生成网格'); return statsOf(model.mesh); };
    // largest distance between boundary mesh nodes and the surface their block face is associated with
    bh.surfaceDeviation = () => {
      const mesh = model.mesh;
      if (!mesh) throw new Error('请先生成网格');
      let dev = 0, n = 0;
      for (const g of mesh.fgrid.values()) {
        if (g.surf == null) continue;
        const s = model.geom.surfaces[g.surf], f = s.fit;
        for (const id of g.ids) {
          const p = [mesh.X[3 * id], mesh.X[3 * id + 1], mesh.X[3 * id + 2]];
          let d;
          if (f.type === 'plane') d = Math.abs(V.dot(V.sub(p, f.o), f.n));
          else if (f.type === 'cyl') { const q = V.sub(p, f.o); d = Math.abs(V.len(V.sub(q, V.mul(f.a, V.dot(q, f.a)))) - f.r); }
          else if (f.type === 'sphere') d = Math.abs(V.dist(p, f.o) - f.r);
          else d = V.dist(p, BH.surfProject(s, p));
          if (d > dev) dev = d;
          n++;
        }
      }
      return { max: dev, nodes: n };
    };
    bh.print = (...a) => { const t = a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); if (host.print) host.print(t); return t; };
    bh.assert = (cond, msg) => { if (!cond) throw new Error('检查未通过：' + (msg || '')); bh.print('通过：' + (msg || '')); };
    bh.help = () => BH.SCRIPT_HELP;

    // ---------- commands (recorded) ----------
    def('importStep', (name, opts) => {
      if (!host.loadGeometry) throw new Error('当前环境不能导入几何');
      return host.loadGeometry(name, opts || {});
    }, true);
    def('reset', () => {
      model.clearGeometry();
      model.loadState({ verts: {}, blocks: {}, eN: {}, eLaw: {}, eA: {}, fA: {}, nv: 1, nb: 1, defN: 10 });
      if (host.reset) host.reset();
    });
    def('clearGeometry', () => { model.clearGeometry(); if (host.reset) host.reset(); });
    const join = (t, what) => ents => {
      const ids = list(ents).map(x => { const r = gRef(x); if (r.t !== t) throw bad(x, what); return r.id; });
      const id = model.joinGeometry(t, ids);
      if (host.geometryChanged) host.geometryChanged();
      return t + id;
    };
    def('joinSurfaces', join('S', '几何面'));
    def('joinCurves', join('C', '几何线'));

    def('blockOnSolid', v => {
      if (!model.geom.solids.length) throw new Error('请先导入几何');
      return bName(v == null ? model.createBlockBox(model.geom.bbox[0], model.geom.bbox[1], '') : model.createBlockOnSolid(solidId(v)));
    });
    def('block', (mn, mx, group) => {
      if (!(mx[0] > mn[0] && mx[1] > mn[1] && mx[2] > mn[2])) throw new Error('最大值必须大于最小值');
      return bName(model.createBlockBox(mn, mx, group || ''));
    });
    def('blockFromVertices', vs => bName(model.createBlockFromVertices(list(vs).map(vId))));
    def('extrude', (f, dist, n) => bName(model.extrudeFace(fKey(f), dist, n)));
    def('split', (e, t, from) => {
      const k = eKey(e), [a, b] = parseKey(k);
      if (from != null) { const o = vId(from); if (o !== a && o !== b) throw new Error('起点不是这条边的端点'); if (o === b) t = 1 - t; }
      const r = model.splitEdge(k, t);
      return { blocks: r.blocks.map(bName), vertices: r.verts.map(vName) };
    });
    def('splitAt', (e, p) => {
      const k = eKey(e), [a, b] = parseKey(k), ab = V.sub(vp(b), vp(a));
      return bh.split(e, V.dot(V.sub(p, vp(a)), ab) / V.dot(ab, ab));
    });
    def('ogrid', (blocks, excl, k, n) => {
      const r = model.ogrid(list(blocks).map(bId), list(excl).map(fKey), k, n);
      return { ring: r.ring.map(bName), inner: r.inner.map(bName) };
    });
    def('deleteBlocks', blocks => { model.deleteBlocks(list(blocks).map(bId)); });
    def('mergeVertices', (keep, drop) => { model.mergeVertices(vId(keep), vId(drop)); });
    def('glue', (tol, vs) => model.mergeCoincident(tol, list(vs).map(vId)));
    def('setGroup', (blocks, name) => {
      const b = list(blocks).map(bId);
      if (!b.length) throw new Error('请先选择块');
      model.setGroup(b, String(name || ''));
    });

    def('moveVertex', (v, p, project) => { model.moveVertex(vId(v), p, !!project); });
    def('setCoord', (vs, c) => {
      const ids = list(vs).map(vId), ax = [c.x, c.y, c.z];
      if (!ids.length) throw new Error('请先选择顶点');
      if (ax.every(x => x == null)) throw new Error('请至少勾选一个分量');
      model.commit('修改顶点坐标', () => { for (const id of ids) ax.forEach((x, i) => { if (x != null) model.st.verts[id].p[i] = +x; }); });
    });
    def('align', (vs, v1, v2) => { model.alignVertices(list(vs).map(vId), vId(v1), vId(v2)); });
    def('project', vs => model.projectVertices(list(vs).map(vId)));
    def('translate', (d, ents) => { model.transform(vidsOf(ents), p => V.add(p, d), '平移'); });
    def('rotate', (axis, deg, ents) => {
      const ax = 'xyz'.indexOf(String(axis).toLowerCase());
      if (ax < 0) throw new Error('轴必须是 x / y / z');
      const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), i = (ax + 1) % 3, j = (ax + 2) % 3;
      model.transform(vidsOf(ents), p => { const q = p.slice(); q[i] = c * p[i] - s * p[j]; q[j] = s * p[i] + c * p[j]; return q; }, '旋转');
    });
    def('scale', (k, ents) => {
      if (!(k > 0)) throw new Error('比例必须大于 0');
      model.transform(vidsOf(ents), p => V.mul(p, k), '缩放');
    });
    def('mirror', (axis, ents) => {
      const ax = 'xyz'.indexOf(String(axis).toLowerCase());
      if (ax < 0) throw new Error('轴必须是 x / y / z');
      model.transform(vidsOf(ents), p => { const q = p.slice(); q[ax] = -q[ax]; return q; }, '镜像');
    });

    def('associate', (ents, target, move) => { model.associate(topoSel(ents), gRef(target), move !== false); });
    def('unassociate', ents => { model.associate(topoSel(ents), null, false); });
    def('autoAssocVertices', (tol, vs, move) => { const v = list(vs).map(vId); return model.autoAssocVertices(v.length ? v : model.boundary().verts, tol, move !== false); });
    def('autoAssocEdges', es => { const e = list(es).map(eKey); return model.autoAssocEdges(e.length ? e : model.boundary().edges); });
    def('autoAssocFaces', fs => { const f = list(fs).map(fKey); return model.autoAssocFaces(f.length ? f : model.boundary().faces); });
    def('autoAssociate', (tol, move) => {
      const r = oneStep(() => model.autoAssociateAll(tol, move !== false));
      return { vertices: r.nv, edges: r.ne, faces: r.nf };
    });

    def('setDefaultN', n => { model.setDefaultN(n); });
    def('setN', (es, n) => {
      const e = list(es).map(eKey);
      if (!e.length) throw new Error('请先选择边');
      model.setEdgeN(e, n);
    });
    def('setSize', (size, es) => { model.setNBySize(size, list(es).map(eKey)); });
    def('setLaw', (es, law, opts) => {
      const e = list(es).map(eKey);
      opts = opts || {};
      if (!e.length) throw new Error('请先选择边');
      if (!['uni', 'geo', 'bigeo', 'hyp', 'beta'].includes(law.type)) throw new Error('未知分布律 ' + law.type);
      if (law.type === 'beta' && !(law.beta > 1)) throw new Error('Beta 必须大于 1');
      const from = Array.isArray(opts.from) ? opts.from : e.map(() => opts.from);
      oneStep(() => e.forEach((k, i) => model.setEdgeLaw([k], law, opts.parallel !== false, from[i] != null ? vId(from[i]) : parseKey(k)[0])));
    });
    def('reverseLaw', es => { model.reverseLaw(list(es).map(eKey)); });

    def('mesh', blocks => model.commitMesh(() => statsOf(BH.generateMesh(model, { blocks: list(blocks).map(bId) }))));
    def('smooth', iters => model.commitMesh(() => {
      // smooth a copy so that the snapshot of the previous step keeps its own node positions
      if (model.mesh) model.mesh = Object.assign({}, model.mesh, { X: model.mesh.X.slice() });
      return statsOf(BH.smoothMesh(model, Math.max(1, iters | 0)));
    }));
    def('clearMesh', () => { model.commitMesh(() => { model.mesh = null; }); });
    def('exportBDF', (name, mat) => {
      const text = BH.exportBDF(model, mat || {});
      if (host.download) host.download(name || 'blockhex.bdf', text);
      return { grid: model.mesh.nn, chexa: model.mesh.ne, bytes: text.length };
    });
    def('exportVTK', name => {
      const text = BH.exportVTK(model);
      if (host.download) host.download(name || 'blockhex.vtk', text);
      return { bytes: text.length };
    });
    def('undo', () => { if (!model.undo()) throw new Error('没有可撤销的操作'); });
    def('redo', () => { if (!model.redo()) throw new Error('没有可重做的操作'); });

    bh.run = async function (code) {
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
      return new AsyncFunction('bh', 'V', code)(bh, V);
    };
    return bh;
  };
})(typeof window !== 'undefined' ? window : globalThis);
