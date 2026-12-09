import re
D='/mnt/d/_mk/blockhex/src/'
def patch(name, pairs):
    p=D+name
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1, (name, a, s.count(a))
        s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)

OPS_NEW = r"""
    // ---- block editing ----
    opCopy: () => run('复制块', () => {
      const off = [num('inCpX'), num('inCpY'), num('inCpZ')];
      return '新块 ' + api.copyBlocks(N('tb'), $('inGroup').value.trim() || undefined, off.some(x => x) ? off : undefined).join(' ');
    }),
    opExtract: () => run('提取块', () => '新块 ' + api.extractBlocks(N('tb'), $('inGroup').value.trim()).join(' ')),
    opSplitAt: () => run('按位置切分', () => {
      const es = N('te'), ref = sel.filter(s => s.type !== 'te' && s.type !== 'tb' && s.type !== 'tf');
      if (es.length !== 1 || ref.length !== 1) throw new Error('请选择 1 条边，再选 1 个顶点或几何点 / 线 / 面（取其中心）作为切分位置');
      const r = api.splitAt(es[0], nameOf(ref[0]), splitOnly());
      return '新增 ' + (r.blocks.length + r.faces.length) + ' 个';
    }),
    opSplitEdgeOnly: () => run('只切边', () => {
      const es = N('te');
      if (es.length !== 1) throw new Error('请选择 1 条边');
      return '新顶点 ' + api.splitEdgeOnly(es[0], num('inSplitT', '比例')).join(' ');
    }),
    opExtend: () => run('延伸切分', () => {
      const ent = N('tb').concat(N('tf')), v = N('tv');
      if (ent.length !== 1 || v.length !== 1) throw new Error('请选择 1 个块（或二维面）和 1 个落在它边上的顶点');
      const r = api.extendSplit(ent[0], v[0]);
      return '新增 ' + (r.blocks.length + r.faces.length) + ' 个';
    }),
    opUnrefine: () => run('反细化', () => {
      const b = N('tb'), e = N('te');
      if (b.length !== 1 || e.length !== 1) throw new Error('请选择 1 个块和 1 条表示方向的边');
      api.unrefine(b[0], e[0], num('inUnref', '系数'));
    }),
    opFuseEdges: () => run('合并边', () => {
      const e = N('te');
      if (e.length !== 2) throw new Error('请选择 2 条边（后选并入先选）');
      api.fuseEdges(e[0], e[1], $('ckMid').checked);
    }),
    opFuseFaces: () => run('合并面', () => {
      const f = N('tf');
      if (f.length !== 2) throw new Error('请选择 2 个块面（后选并入先选）');
      api.fuseFaces(f[0], f[1], $('ckMid').checked);
    }),
    opInsertHole: () => run('插入孔', () => '复制了 ' + api.insertHole(N('tf')) + ' 个顶点'),
    opFuseBlocks: () => run('合并两个块', () => {
      const b = N('tb');
      if (b.length !== 2) throw new Error('请选择 2 个共用一个面的块');
      api.fuseBlocks(b[0], b[1]);
    }),
    opJoinEdges: () => run('接合边', () => {
      const e = N('te');
      if (e.length !== 2) throw new Error('请选择 2 条首尾相接的边');
      api.joinEdges(e[0], e[1]);
    }),
    opGroupAdd: () => run('加入分组', () => { api.addToGroup(topoNames(), $('inGroup').value.trim()); }),
    opGroupDel: () => run('移出分组', () => { api.removeFromGroup(topoNames(), $('inGroup').value.trim()); }),
    opAlignSurf: () => run('对齐到几何面', () => {
      const v = N('tv'), s = N('gs'), ref = sel.filter(x => x.type === 'tv' || x.type === 'gp').map(nameOf);
      if (s.length !== 1 || ref.length !== 3 || !v.length || ref[0] !== v[0]) throw new Error('请先选要移动的顶点，再选确定直线的 2 个点（顶点或几何点），最后选 1 个几何面');
      api.alignOnSurface(ref[0], ref[1], ref[2], s[0]);
    }),
    opVertex: () => run('创建顶点', () => {
      const g = N('gp');
      return g.length ? g.map(p => api.vertex(p)).join(' ') : api.vertex([num('inVX'), num('inVY'), num('inVZ')]);
    }),
    opEdge: () => run('创建边', () => {
      const v = N('tv'), c = N('gc');
      if (c.length) return c.map(x => api.edge(x)).join(' ');
      if (v.length !== 2) throw new Error('请选择 2 个顶点，或选择几何线');
      return api.edge(v[0], v[1]);
    }),
    opFace: () => run('创建二维面', () => {
      const v = N('tv'), s = N('gs'), mode = $('selFaceMode').value;
      if (s.length) return s.map(x => api.face(x, { mode, assoc: $('ckFaceAssoc').checked })).join(' ');
      if (v.length !== 4) throw new Error('请按绕一圈的顺序选 4 个顶点，或选择几何面');
      return api.face(v);
    }),
    opOgridF: () => run('面 O 型切分', () => {
      const r = api.ogridFaces(N('tf'), N('te'), num('inOgK', '比例'), num('inOgN', '层数'));
      return '新增 ' + r.ring.length + ' 个环绕面';
    }),
    opRevolve: () => run('旋转生成块', () => {
      const e = N('te');
      if (e.length > 1) throw new Error('最多选 1 条边作为 O 型线');
      return '生成 ' + api.revolve(e[0], $('selRevol').value, num('inRevK', '比例')).length + ' 个块';
    }),
"""

patch('app.js', [
 ("    opDelete: () => run('删除块', () => { api.deleteBlocks(N('tb')); }),",
  "    opDelete: () => run('删除', () => {\n      const e = topoNames();\n      if (e.every(x => x[0] === 'B') && !$('ckKeepLower').checked) api.deleteBlocks(e); else api.deleteEntities(e, { keepLower: $('ckKeepLower').checked });\n    }),"),
 ("    opMerge2: () => run('合并顶点', () => {\n      const v = N('tv');\n      if (v.length !== 2) throw new Error('请选择 2 个顶点');\n      api.mergeVertices(v[0], v[1]);\n    }),",
  "    opMerge2: () => run('合并顶点', () => {\n      const v = N('tv');\n      if (v.length < 2) throw new Error('请选择至少 2 个顶点（其余并入第一个）');\n      api.mergeVertices(v[0], v.length === 2 ? v[1] : v.slice(1), $('ckMid').checked || undefined);\n    }),"),
 ("    opGroup: () => run('设置分组', () => { api.setGroup(N('tb'), $('inGroup').value.trim()); }),",
  "    opGroup: () => run('设置分组', () => { api.setGroup(topoNames(), $('inGroup').value.trim()); }),"),
 ("    opBlockOnSolid: () => run('在几何体上建块', () => {\n      const vs = N('gv');\n      if (vs.length) vs.forEach(v => api.blockOnSolid(v)); else api.blockOnSolid();\n    }),",
  "    opBlockOnSolid: () => run('在几何体上建块', () => {\n      const vs = N('gv'), mode = $('selSolidMode').value;\n      const opts = mode === 'box' ? undefined : mode === 'ogrid' ? { mode, ratio: num('inOgK', '比例'), n: num('inOgN', '层数') } : { mode };\n      if (vs.length) vs.forEach(v => api.blockOnSolid(v, opts)); else api.blockOnSolid(undefined, opts);\n    }),"),
 ("      return '新增 ' + api.split(es[0], num('inSplitT', '比例')).blocks.length + ' 个块';\n    }),",
  "      const r = api.split(es[0], num('inSplitT', '比例'), undefined, splitOnly());\n      return '新增 ' + (r.blocks.length + r.faces.length) + ' 个';\n    }),"),
 ("      const r = api.ogrid(N('tb'), N('tf'), num('inOgK', '比例'), num('inOgN', '层数'));",
  "      const r = api.ogrid(N('tb'), N('tf'), num('inOgK', '比例'), num('inOgN', '层数'), $('ckOgProp').checked ? { propagate: true } : undefined);"),
 ("    opRotate: () => run('旋转', () => { api.rotate('xyz'[$('inRotAxis').selectedIndex], num('inRotAng', '角度'), undef(blocksOrVerts())); }),\n    opScale: () => run('缩放', () => { api.scale(num('inScale', '比例'), undef(blocksOrVerts())); }),\n    opMirror: () => run('镜像', () => { api.mirror('xyz'[+$('inMirror').value], undef(blocksOrVerts())); }),",
  "    opRotate: () => run('旋转', () => {\n      const i = $('inRotAxis').selectedIndex, c = vec3('inCenter', '中心');\n      api.rotate(i < 3 ? 'xyz'[i] : vec3('inRotDir', '方向'), num('inRotAng', '角度'), undef(blocksOrVerts()), c.some(x => x) ? { center: c } : undefined);\n    }),\n    opScale: () => run('缩放', () => { const c = vec3('inCenter', '中心'); api.scale(num('inScale', '比例'), undef(blocksOrVerts()), c.some(x => x) ? c : undefined); }),\n    opMirror: () => run('镜像', () => {\n      const i = +$('inMirror').value, c = vec3('inCenter', '中心');\n      api.mirror(i < 3 ? 'xyz'[i] : vec3('inRotDir', '方向'), undef(blocksOrVerts()), c.some(x => x) ? c : undefined);\n    }),"),
 ("    opAssoc: () => run('关联', () => {", OPS_NEW.lstrip('\n') + "\n    opAssoc: () => run('关联', () => {"),
 ("  const undef = a => a.length ? a : undefined;",
  "  const undef = a => a.length ? a : undefined;\n  const topoNames = () => sel.filter(s => s.type[0] === 't').map(nameOf);\n  const vec3 = (id, name) => { const v = $(id).value.split(/[\\s,;]+/).filter(Boolean).map(Number); if (v.length !== 3 || v.some(x => !isFinite(x))) throw new Error(name + ' 需要 3 个数'); return v; };\n  // \"only the selected blocks / 2D faces\" option of the split commands\n  const splitOnly = () => { if (!$('ckSplitOnly').checked) return undefined; const o = N('tb').concat(sel.filter(s => s.type === 'tf' && model.derive().faces.get(s.id) && !model.derive().faces.get(s.id).blocks.length).map(nameOf)); if (!o.length) throw new Error('勾选了“只切所选”，请同时选中要切的块或二维面'); return { only: o }; };"),
 # rendering
 ("      const vis = f.blocks.filter(blockVisible);\n      if (vis.length !== 1) continue;\n      const P = f.loop.map(v => st.verts[v].p), c = rgb(st.fA[k] != null ? ACOL.S : ACOL.none);\n      PK.faces.push({ key: k, P, bid: vis[0] });\n      for (const i of [0, 1, 2, 0, 2, 3]) { fp.push(P[i]); fc.push(c); }",
  "      const vis = f.blocks.filter(blockVisible);\n      // faces of one visible block, and 2D faces that belong to no block\n      if (f.blocks.length ? vis.length !== 1 : false) continue;\n      const P = f.loop.map(v => st.verts[v].p), c = rgb(st.fA[k] != null ? ACOL.S : ACOL.none);\n      PK.faces.push({ key: k, P, bid: vis[0] });\n      for (const i of (P.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3])) { fp.push(P[i]); fc.push(c); }"),
 ("      if (!e.blocks.some(blockVisible)) continue;\n      const pl = model.edgePolyline(k, 24)", "      if (e.blocks.length && !e.blocks.some(blockVisible)) continue;\n      const pl = model.edgePolyline(k, 24)"),
 ("    const vp = [], vc = [];\n    for (const id of vset) {", "    for (const id in st.verts) if (st.verts[id].free) vset.add(+id);\n    const vp = [], vc = [];\n    for (const id of vset) {"),
 ("      if (view.color === 'q') c = qcolor(mesh.quality[s.e]);\n      else if (view.color === 'b')", "      if (s.e < 0) c = [0.72, 0.8, 0.9];\n      else if (view.color === 'q') c = qcolor(mesh.quality[s.e]);\n      else if (view.color === 'b')"),
 ("    const quad = P => { for (const i of [0, 1, 2, 0, 2, 3]) tris.push(P[i]); };", "    const quad = P => { for (const i of (P.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3])) tris.push(P[i]); };"),
 ("        const t = rayTri(ray.o, ray.d, f.P[0], f.P[1], f.P[2]) || rayTri(ray.o, ray.d, f.P[0], f.P[2], f.P[3]);\n        if (t != null && t < bd) { bd = t; best = filt.tf ? { type: 'tf', id: f.key } : { type: 'tb', id: f.bid }; }",
  "        const t = rayTri(ray.o, ray.d, f.P[0], f.P[1], f.P[2]) || (f.P.length > 3 ? rayTri(ray.o, ray.d, f.P[0], f.P[2], f.P[3]) : null);\n        if (t != null && t < bd && (filt.tf || f.bid != null)) { bd = t; best = filt.tf ? { type: 'tf', id: f.key } : { type: 'tb', id: f.bid }; }"),
 ("      L.push('分组 ' + (b.g || '(无)'), '段数 ' + [[0, 1], [0, 3], [0, 4]].map(([i, j]) => model.N(ekey(b.v[i], b.v[j]))).join(' × '), '顶点 ' + b.v.map(v => 'N' + v).join(' '));",
  "      const nd = new Set(b.v).size;\n      L.push('分组 ' + (model.blockGroups(s.id).join(', ') || '(无)'), '段数 ' + model.blockN(s.id).join(' × ') + (b.r ? '（反细化 ' + b.r.join('×') + '）' : ''), '顶点 ' + b.v.map(v => 'N' + v).join(' '),\n        nd === 8 ? (model.isComposite(s.id) ? '含复合边 / 复合面（相邻块被单独切过）' : '六面体块') : nd === 6 ? '退化块：三棱柱' : '退化块：四棱锥');"),
 ("      const n = [[0, 1], [0, 3], [0, 4]].map(([i, j]) => model.N(ekey(b.v[i], b.v[j]))).join('×');", "      const n = model.blockN(+id).join('×');"),
 ("      d.firstChild.textContent = 'B' + id + (b.g ? ' [' + b.g + ']' : '');", "      d.firstChild.textContent = 'B' + id + (b.g ? ' [' + model.blockGroups(+id).join(',') + ']' : '');"),
 ("      L.push('关联 ' + (st.fA[s.id] != null ? '几何面 S' + st.fA[s.id] : '无'), '所属块 ' + f.blocks.map(b => 'B' + b).join(' '), f.blocks.length === 1 ? '外表面' : '内部面');",
  "      L.push('关联 ' + (st.fA[s.id] != null ? '几何面 S' + st.fA[s.id] : '无'), '所属块 ' + f.blocks.map(b => 'B' + b).join(' '), !f.blocks.length ? '二维面（不属于任何块）' : f.blocks.length === 1 ? '外表面' : '内部面');\n      const fg = model.entityGroups('f', s.id);\n      if (fg.length) L.push('分组 ' + fg.join(', '));"),
 ("  const CREATES = new Set(['blockOnSolid', 'block', 'blockFromVertices', 'extrude']);", "  const CREATES = new Set(['blockOnSolid', 'block', 'blockFromVertices', 'extrude', 'copyBlocks', 'extractBlocks', 'revolve']);"),
 ("reverseLaw: '分布反向', mesh:", "reverseLaw: '分布反向', fuseEdges: '合并边', fuseFaces: '合并面', insertHole: '插入孔', copyBlocks: '复制块', extractBlocks: '提取块', addToGroup: '加入分组',\n    removeFromGroup: '移出分组', alignOnSurface: '对齐到几何面', splitEdgeOnly: '只切边', extendSplit: '延伸切分', fuseBlocks: '合并两个块', joinEdges: '接合边', unrefine: '反细化块',\n    vertex: '创建顶点', edge: '创建边', face: '创建二维面', ogridFaces: '面 O 型切分', revolve: '旋转生成块', deleteEntities: '删除拓扑实体', mesh:"),
 ("    const cutOnly = s.name === 'split' || s.name === 'splitAt';", "    const cutOnly = s.name === 'split' || s.name === 'splitAt' || s.name === 'extendSplit';"),
 # drag
 ("        let p = [0, 1, 2].map(k => drag.orig[k] + ax.right.getComponent(k) * (x - drag.x0) * wpp - ax.up.getComponent(k) * (y - drag.y0) * wpp);\n        if (v.a) p = model.assocProject(v.a, p);",
  "        let p = [0, 1, 2].map(k => drag.orig[k] + ax.right.getComponent(k) * (x - drag.x0) * wpp - ax.up.getComponent(k) * (y - drag.y0) * wpp);\n        // Magix3D vertex positioning: free in the screen plane, or along X / Y / Z (keys x y z, space = free), or on a chosen curve / surface\n        const lock = +$('selDragAxis').value, cg = $('ckDragGeom').checked ? sel.filter(q => q.type === 'gc' || q.type === 'gs') : [];\n        if (lock >= 0) {\n          const u = [0, 1, 2].map(k => k === lock ? 1 : 0), f = [ax.fwd.x, ax.fwd.y, ax.fwd.z], us = V.sub(u, V.mul(f, V.dot(u, f))), l2 = V.dot(us, us);\n          p = l2 > 1e-6 ? V.add(drag.orig, V.mul(u, V.dot(V.sub(p, drag.orig), us) / l2)) : drag.orig.slice();\n        }\n        if (cg.length === 1) p = cg[0].type === 'gc' ? BH.curveProject(model.geom.curves[cg[0].id], p).p : BH.surfProject(model.geom.surfaces[cg[0].id], p);\n        else if (v.a) p = model.assocProject(v.a, p);"),
 ("      else if (e.key === 'Delete') OPS.opDelete();", "      else if (e.key === 'Delete') OPS.opDelete();\n      else if ($('ckDrag').checked && 'xyz '.includes(e.key.toLowerCase())) { $('selDragAxis').value = 'xyz'.indexOf(e.key.toLowerCase()); log('拖动方向：' + $('selDragAxis').selectedOptions[0].textContent); e.preventDefault(); }"),
])

patch('index.html', [
 ('        <button data-tab="vert">顶点</button>', '        <button data-tab="twod">二维</button>\n        <button data-tab="vert">顶点</button>'),
 ('        <div class="row"><button id="opBlockOnSolid">在几何体包围盒上建块</button></div>\n        <p class="hint">选中几何体则只包该体；不选则包住全部几何。</p>',
  '        <div class="row"><label>方式 <select id="selSolidMode"><option value="box">包围盒（不关联）</option><option value="structured">结构块（关联点线面）</option><option value="ogrid">O 型块（圆柱 / 球）</option></select></label><button id="opBlockOnSolid">在几何体上建块</button></div>\n        <p class="hint">选中几何体则只对该体；不选则包住全部几何。结构块要求几何体是 8 点 12 线 6 面；O 型块用下面 O 型切分的比例和层数。</p>'),
 ('        <div class="row"><label>比例 <input id="inSplitT" value="0.5"></label><button id="opSplit">沿所选边切分</button></div>\n        <p class="hint">在视图里点边的哪个位置，比例就取那个位置；切分会贯穿整层块以保持共形。</p>',
  '        <div class="row"><label>比例 <input id="inSplitT" value="0.5"></label><button id="opSplit">沿所选边切分</button></div>\n        <div class="row"><button id="opSplitAt">按所选顶点 / 几何实体的位置切分</button></div>\n        <div class="row"><label><input type="checkbox" id="ckSplitOnly">只切所选的块 / 二维面（相邻块不切，变成复合面）</label></div>\n        <div class="row"><button id="opExtend">延伸切分（块或二维面 + 边上的顶点）</button></div>\n        <div class="row"><button id="opSplitEdgeOnly">只切边（不切块）</button><button id="opJoinEdges">接合 2 条边</button></div>\n        <div class="row"><label>系数 <input id="inUnref" value="2"></label><button id="opUnrefine">反细化（块 + 方向边）</button></div>\n        <p class="hint">在视图里点边的哪个位置，比例就取那个位置；不勾选时切分贯穿整层块。反细化后网格在该块处为半共形（有悬挂节点）。</p>'),
 ('        <p class="hint">选块（可多个）；再选不需要包边的块面作为排除面（可不选）。</p>',
  '        <div class="row"><label><input type="checkbox" id="ckOgProp">排除面后面的相邻块一起切</label></div>\n        <p class="hint">选块（可多个）；再选不需要包边的块面作为排除面（可不选）。</p>'),
 ('        <div class="row"><button id="opDelete">删除所选块</button></div>\n        <div class="row"><button id="opMerge2">合并 2 个顶点 (后选并入先选)</button></div>',
  '        <div class="row"><button id="opDelete">删除所选顶点 / 边 / 面 / 块</button></div>\n        <div class="row"><label><input type="checkbox" id="ckKeepLower">保留低一维的实体（块删后留下面，面删后留下边）</label></div>\n        <div class="row"><button id="opMerge2">合并顶点</button><button id="opFuseEdges">合并 2 条边</button><button id="opFuseFaces">合并 2 个面</button></div>\n        <div class="row"><label><input type="checkbox" id="ckMid">保留的顶点放到中点</label></div>\n        <p class="hint">后选的并入先选的。同一块内合并 2 条边得到三棱柱块，把一个面的 4 个顶点合成 1 个得到四棱锥块。</p>\n        <div class="row"><button id="opFuseBlocks">合并 2 个块为 1 个</button><button id="opInsertHole">插入孔（分开所选公共面）</button></div>\n        <div class="row grid3"><input id="inCpX" value="0" title="复制偏移 dX"><input id="inCpY" value="0" title="dY"><input id="inCpZ" value="0" title="dZ"></div>\n        <div class="row"><button id="opCopy">复制所选块（偏移 dX dY dZ）</button><button id="opExtract">提取所选块</button></div>'),
 ('        <div class="row"><label>组名 <input id="inGroup" value="PART1" class="wide"></label><button id="opGroup">设置</button></div>',
  '        <div class="row"><label>组名 <input id="inGroup" value="PART1" class="wide"></label></div>\n        <div class="row"><button id="opGroup">设为该组</button><button id="opGroupAdd">加入</button><button id="opGroupDel">移出</button></div>\n        <p class="hint">对所选顶点 / 边 / 面 / 块生效；一个实体可以属于多个组。块的第一个组决定 BDF 里的 PSOLID，其余组和点线面的组导出为 SET1。</p>'),
 ('      <section data-panel="vert" hidden>',
  '      <section data-panel="twod" hidden>\n        <h4>独立顶点 / 边 / 二维面</h4>\n        <div class="row"><button id="opVertex">创建顶点（所选几何点，或“顶点”页的坐标）</button></div>\n        <div class="row"><button id="opEdge">创建边（2 个顶点，或所选几何线）</button></div>\n        <div class="row"><label>方式 <select id="selFaceMode"><option value="structured">结构面（关联点线面）</option><option value="free">自由面</option><option value="unstructured">非结构面</option></select></label><label><input type="checkbox" id="ckFaceAssoc" checked>关联到面</label></div>\n        <div class="row"><button id="opFace">创建二维面（4 个顶点，或所选几何面）</button></div>\n        <p class="hint">二维面的切分、延伸切分、删除、分组、关联、段数都用“分块 / 关联 / 离散”页里同样的按钮。没有块的二维面会划成四边形，导出为 CQUAD4。</p>\n        <h4>面 O 型切分</h4>\n        <div class="row"><button id="opOgridF">对所选二维面做 O 型切分</button></div>\n        <p class="hint">比例和层数用“分块”页 O 型切分的输入；同时选中的边作为不包边的排除边。</p>\n        <h4>旋转生成块（绕 X 轴）</h4>\n        <div class="row"><label>范围 <select id="selRevol"><option value="quarter">1/4 圈</option><option value="half">半圈</option><option value="full">整圈</option></select></label><label>O 型比例 <input id="inRevK" value="1"></label></div>\n        <div class="row"><button id="opRevolve">旋转全部二维面生成块</button></div>\n        <p class="hint">可选 1 条边指定 O 型线（之前用切分画在二维面里的那条线）：线上方的面旋转成块，线和轴之间的面变成一个中心块。不选 O 型线时，贴着轴的面旋转成三棱柱退化块。</p>\n      </section>\n\n      <section data-panel="vert" hidden>'),
 ('        <div class="row"><label><input type="checkbox" id="ckDrag">拖动模式（按住顶点拖动，受关联几何约束）</label></div>',
  '        <div class="row"><label><input type="checkbox" id="ckDrag">拖动模式（按住顶点拖动，受关联几何约束）</label></div>\n        <div class="row"><label>拖动方向 <select id="selDragAxis"><option value="-1">屏幕平面</option><option value="0">只沿 X</option><option value="1">只沿 Y</option><option value="2">只沿 Z</option></select></label></div>\n        <div class="row"><label><input type="checkbox" id="ckDragGeom">约束在所选的几何线 / 面上</label></div>\n        <p class="hint">拖动模式下按 x / y / z 键锁定方向，空格恢复屏幕平面。</p>'),
 ('        <div class="row"><button id="opAlign">对齐到前两个所选顶点的连线</button></div>',
  '        <div class="row"><button id="opAlign">对齐到前两个所选顶点的连线</button></div>\n        <div class="row"><button id="opAlignSurf">对齐到几何面（顶点 + 2 个点定直线 + 几何面）</button></div>'),
 ('<label>轴 <select id="inRotAxis"><option>X</option><option>Y</option><option selected>Z</option></select></label>',
  '<label>轴 <select id="inRotAxis"><option>X</option><option>Y</option><option selected>Z</option><option>自定义</option></select></label>'),
 ('<option value="2">XY (Z=0)</option></select></label><button id="opMirror">镜像</button></div>\n        <p class="hint">旋转 / 缩放 / 镜像以原点为中心。几何不随拓扑移动，被移动实体的几何关联会清除。</p>',
  '<option value="2">XY (Z=0)</option><option value="3">自定义法向</option></select></label><button id="opMirror">镜像</button></div>\n        <div class="row"><label>自定义方向 <input id="inRotDir" value="0 0 1" class="wide"></label></div>\n        <div class="row"><label>中心 / 过点 <input id="inCenter" value="0 0 0" class="wide"></label></div>\n        <p class="hint">旋转轴、缩放中心、镜像平面都过“中心 / 过点”。几何不随拓扑移动，被移动实体的几何关联会清除。</p>'),
])
print('ok')
