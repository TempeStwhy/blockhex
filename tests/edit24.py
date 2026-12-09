p='/mnt/d/_mk/blockhex/src/script.js'
s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert s.count(a)==1, (a, s.count(a))
    s=s.replace(a,b)
rep("    def('moveVertex',", open('/mnt/d/_mk/blockhex/tests/script_more.js.txt',encoding='utf-8').read()+"    def('moveVertex',")
rep("if (!/^F\\d+(-\\d+){3}$/.test(s)) throw bad(x, '块面');", "if (!/^F\\d+(-\\d+){2,3}$/.test(s)) throw bad(x, '块面');")
rep("      model.loadState({ verts: {}, blocks: {}, eN: {}, eLaw: {}, eA: {}, fA: {}, nv: 1, nb: 1, defN: 10 });", "      model.loadState(BH.emptyState());")
rep("""    def('blockOnSolid', v => {
      if (!model.geom.solids.length) throw new Error('请先导入几何');
      return bName(v == null ? model.createBlockBox(model.geom.bbox[0], model.geom.bbox[1], '') : model.createBlockOnSolid(solidId(v)));
    });""","""    // opts.mode: 'box' (bounding box, no association) | 'structured' (associated with the points / curves / surfaces
    // of a box-like solid) | 'ogrid' (cylinder or sphere, opts.ratio, opts.n layers)
    def('blockOnSolid', (v, opts) => {
      if (!model.geom.solids.length) throw new Error('请先导入几何');
      const mode = (opts && opts.mode) || 'box';
      if (mode === 'box') return bName(v == null ? model.createBlockBox(model.geom.bbox[0], model.geom.bbox[1], '') : model.createBlockOnSolid(solidId(v)));
      const sid = v == null ? 0 : solidId(v);
      if (mode === 'structured') return bName(model.createStructuredOnSolid(sid));
      if (mode !== 'ogrid') throw new Error('未知建块方式 ' + mode);
      const r = ogridOnSolid(sid, opts.ratio, opts.n);
      return { ring: r.ring.map(bName), inner: r.inner.map(bName) };
    });""")
rep("""    def('split', (e, t, from) => {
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
      const r = model.ogrid(list(blocks).map(bId), list(excl).map(fKey), k, n);""","""    // opts.only = [B / 2D face F]: cut only these (Magix3D splitBlocks / splitFaces); without it the whole sheet (splitAllBlocks)
    def('split', (e, t, from, opts) => {
      const k = eKey(e), [a, b] = parseKey(k);
      if (from != null) { const o = vId(from); if (o !== a && o !== b) throw new Error('起点不是这条边的端点'); if (o === b) t = 1 - t; }
      let allow = null;
      if (opts && opts.only) { allow = { blocks: [], faces: [] }; for (const x of list(opts.only)) { if (String(x)[0] === 'B') allow.blocks.push(bId(x)); else allow.faces.push(f2Id(x)); } }
      const r = model.splitEdge(k, t, allow);
      return { blocks: r.blocks.map(bName), faces: r.faces.map(f2Name), vertices: r.verts.map(vName) };
    });
    // p: a point [x,y,z], or the name of a vertex / geometric entity whose centre gives the position
    def('splitAt', (e, p, opts) => {
      const k = eKey(e), [a, b] = parseKey(k), ab = V.sub(vp(b), vp(a));
      return bh.split(e, V.dot(V.sub(pointOf(p), vp(a)), ab) / V.dot(ab, ab), undefined, opts);
    });
    def('ogrid', (blocks, excl, k, n, opts) => {
      const r = model.ogrid(list(blocks).map(bId), list(excl).map(fKey), k, n, !!(opts && opts.propagate));""")
rep("    def('mergeVertices', (keep, drop) => { model.mergeVertices(vId(keep), vId(drop)); });", "    def('mergeVertices', (keep, drop, mid) => { model.mergeVertices(vId(keep), vId(drop), !!mid); });")
rep("""    def('setGroup', (blocks, name) => {
      const b = list(blocks).map(bId);
      if (!b.length) throw new Error('请先选择块');
      model.setGroup(b, String(name || ''));
    });""","""    def('setGroup', (ents, name) => {
      const sel = topoSel(ents);
      if (!sel.blocks.length && !sel.verts.length && !sel.edges.length && !sel.faces.length) throw new Error('请先选择块');
      model.editGroup('set', sel, String(name || ''));
    });""")
a=s.index("    def('rotate', (axis, deg, ents) => {"); b=s.index("    def('associate',")
s=s[:a]+"""    // axis: 'x' | 'y' | 'z' | [dx,dy,dz]; opts.center: a point of the axis (default the origin)
    def('rotate', (axis, deg, ents, opts) => {
      const u = typeof axis === 'string' ? AX[axis.toLowerCase()] : V.norm(axis), c = (opts && opts.center) ? pointOf(opts.center) : [0, 0, 0];
      if (!u || !(V.len(u) > 0)) throw new Error('轴必须是 x / y / z 或一个方向向量');
      const a = deg * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
      // Rodrigues' rotation about the line (c, u)
      model.transform(vidsOf(ents), p => { const q = V.sub(p, c); return V.add(c, V.add(V.add(V.mul(q, cs), V.mul(V.cross(u, q), sn)), V.mul(u, V.dot(u, q) * (1 - cs)))); }, '旋转');
    });
    def('scale', (k, ents, center) => {
      if (!(k > 0)) throw new Error('比例必须大于 0');
      const c = center ? pointOf(center) : [0, 0, 0];
      model.transform(vidsOf(ents), p => V.add(c, V.mul(V.sub(p, c), k)), '缩放');
    });
    // plane through `point` (default the origin) with normal axis: 'x' | 'y' | 'z' | [nx,ny,nz]
    def('mirror', (axis, ents, point) => {
      const n = typeof axis === 'string' ? AX[axis.toLowerCase()] : V.norm(axis), c = point ? pointOf(point) : [0, 0, 0];
      if (!n || !(V.len(n) > 0)) throw new Error('法向必须是 x / y / z 或一个方向向量');
      model.transform(vidsOf(ents), p => V.sub(p, V.mul(n, 2 * V.dot(V.sub(p, c), n))), '镜像');
    });

"""+s[b:]
rep("      blocks: Object.keys(model.st.blocks).length, vertices: Object.keys(model.st.verts).length",
    "      blocks: Object.keys(model.st.blocks).length, vertices: Object.keys(model.st.verts).length, faces2D: Object.keys(model.st.f2 || {}).length")
rep("return { nodes: mesh.nn, hexa: mesh.ne, qmin: mesh.qmin,", "return { nodes: mesh.nn, hexa: mesh.ne, quads: mesh.nq || 0, qmin: mesh.qmin,")
rep("""    '【建块】 bh.blockOnSolid(V?) bh.block(min,max,组名?) bh.blockFromVertices([8个N]) bh.extrude(F,距离,层数)',
    '【切分】 bh.split(E,比例,起点N?) bh.splitAt(E,p) bh.ogrid([B],[排除F],比例,层数)',
    '【删改】 bh.deleteBlocks([B]) bh.mergeVertices(保留N,并入N) bh.glue(容差,[N]?) bh.setGroup([B],组名)',""",
"""    '【建块】 bh.blockOnSolid(V?,{mode:"box|structured|ogrid",ratio,n}) bh.block(min,max,组名?) bh.blockFromVertices([8个N]) bh.extrude(F,距离,层数)',
    '         bh.copyBlocks([B],组名?,[dx,dy,dz]?) bh.extractBlocks([B],组名)',
    '【切分】 bh.split(E,比例,起点N?,{only:[B或二维F]}) bh.splitAt(E,点或实体名,{only}) bh.extendSplit(B或F,边上的N) bh.splitEdgeOnly(E,比例)',
    '         bh.ogrid([B],[排除F],比例,层数,{propagate:true}) bh.unrefine(B,E,系数)',
    '【删改】 bh.deleteBlocks([B]) bh.deleteEntities([N/E/F/B],{keepLower}) bh.glue(容差,[N]?) bh.insertHole([F])',
    '         bh.mergeVertices(保留N,并入N,取中点?) bh.fuseEdges(E1,E2,取中点?) bh.fuseFaces(F1,F2,取中点?)  同一块内合并得到退化块',
    '         bh.fuseBlocks(B1,B2) bh.joinEdges(E1,E2)',
    '【分组】 bh.setGroup([N/E/F/B],组名) bh.addToGroup(…,组名) bh.removeFromGroup(…,组名) bh.groups()',
    '【二维】 bh.vertex(p或P) bh.edge(N1,N2) bh.edge(C) bh.face([4个N]) bh.face(S,{mode:"structured|free",assoc}) bh.faces2D()',
    '         bh.ogridFaces([F],[排除E],比例,层数) bh.revolve(O型线E或null,"quarter|half|full",比例)',""")
rep("""    '【顶点】 bh.moveVertex(N,p,投影?) bh.setCoord([N],{x,y,z}) bh.align([N],N1,N2) bh.project([N]?)',
    '【变换】 bh.translate([dx,dy,dz],[B或N]?) bh.rotate("z",角度,…) bh.scale(k,…) bh.mirror("x",…)',""",
"""    '【顶点】 bh.moveVertex(N,p,投影?) bh.setCoord([N],{x,y,z}) bh.align([N],N1,N2) bh.alignOnSurface(N,点1,点2,S) bh.project([N]?)',
    '【变换】 bh.translate([dx,dy,dz],[B或N]?) bh.rotate("z"或[方向],角度,[实体]?,{center}) bh.scale(k,[实体]?,中心?) bh.mirror("x"或[法向],[实体]?,平面上一点?)',""")
open(p,'w',encoding='utf-8').write(s)
print('ok')
s=open(p,encoding='utf-8').read()
rep("    const vidsOf = ents => { const s = topoSel(ents); return s.blocks.length ? model.blockVerts(s.blocks).concat(s.verts) : s.verts; };",
    "    const vidsOf = ents => { const s = topoSel(ents), D = model.derive(); return [...new Set(model.blockVerts(s.blocks).concat(s.verts, s.edges.flatMap(parseKey), s.faces.flatMap(k => D.faces.get(k).loop)))]; };")
open(p,'w',encoding='utf-8').write(s)
print('ok2')
