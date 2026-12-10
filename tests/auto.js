// scripted end-to-end scenarios driven through the real UI handlers; results go to <pre id="out">
(function () {
  const A = window.BHApp, m = A.model, V = BH.V, out = [];
  const prm = Object.fromEntries(location.hash.slice(1).split('&').filter(Boolean).map(s => s.split('=')));
  const pre = document.createElement('pre'); pre.id = 'out'; pre.style.display = 'none'; document.body.appendChild(pre);
  // headless Edge runs these pages on a virtual clock, and an endless CSS animation keeps that clock running while the
  // page waits for real work (compiling the geometry kernel): the moving bar of the status line stands still here
  if (!prm.anim) document.head.appendChild(document.createElement('style')).textContent = '#stBusy::after { animation: none !important; }';
  const say = s => { out.push(s); pre.textContent = out.join('\n'); };
  const lastLog = () => document.getElementById('log').firstChild.textContent;
  const cv = document.getElementById('cv');
  function click(p) {
    const s = A.toScreen(p), r = cv.getBoundingClientRect();
    for (const t of ['pointerdown', 'pointerup']) cv.dispatchEvent(new PointerEvent(t, { clientX: r.left + s[0], clientY: r.top + s[1], button: 0, bubbles: true, pointerId: 1 }));
  }
  const setFilter = on => document.querySelectorAll('[data-f]').forEach(b => { if (A.filt[b.dataset.f] !== on.includes(b.dataset.f)) b.click(); });
  const faceCenter = k => V.mean(m.derive().faces.get(k).loop.map(v => m.vp(v)));
  const step = (n, name) => { say('[' + n + '] ' + name + ' -> ' + lastLog()); return prm.stop && +prm.stop === n; };
  const S = {};
  S.hollow = async function () {
    await A.api.importStep('bh_hollow_box.step');   // same path as the example drop-down
    if (step(1, '导入')) return;
    setFilter(['gv']); click([0.5, 0.02, 0.5]);
    say('  picked: ' + A.sel.map(s => s.type + s.id).join(' '));
    A.OPS.opBlockOnSolid(); A.clearSel();
    if (step(2, '建块')) return;
    setFilter(['tb']); click([0.5, 0.02, 0.5]);
    setFilter(['tf']); A.setView('z'); click([0.5, 0.5, 1]);
    const bottom = [...m.derive().faces.keys()].find(k => Math.abs(faceCenter(k)[2]) < 1e-9);
    A.toggleSel({ type: 'tf', id: bottom });
    say('  picked: ' + A.sel.map(s => s.type + s.id).join(' '));
    A.setView('iso');
    if (prm.stop && +prm.stop === 25) { say('[25] 选择完成'); return; }
    A.OPS.opOgrid(); A.clearSel();
    if (step(3, 'O型切分')) return;
    const inner = Object.keys(m.st.blocks).map(Number).find(b => { const c = V.mean(m.st.blocks[b].v.map(v => m.vp(v))); return Math.hypot(c[0] - .5, c[1] - .5) < 1e-6; });
    document.querySelectorAll('#blockList div').forEach(d => { if (d.firstChild.textContent.startsWith('B' + inner)) d.click(); });
    say('  picked: ' + A.sel.map(s => s.type + s.id).join(' '));
    A.OPS.opDelete(); A.clearSel();
    if (step(4, '删除中心块')) return;
    const holeFaces = m.boundary().faces.filter(k => { const c = faceCenter(k); return Math.abs(c[2] - .5) < .1 && Math.hypot(c[0] - .5, c[1] - .5) < .3; });
    holeFaces.forEach(k => A.toggleSel({ type: 'tf', id: k }));
    setFilter(['gs']); click([0.5 - 0.128, 0.5 + 0.154, 0.9]);
    say('  picked: ' + A.sel.map(s => s.type + s.id).join(' '));
    A.setView('iso');
    A.OPS.opAssoc(); A.clearSel();
    if (step(5, '关联圆柱面')) return;
    A.OPS.opMesh();
    document.querySelector('[data-show=tf]').click(); document.querySelector('[data-show=gs]').click();
    if (step(6, '生成网格')) return;
    A.OPS.opBDF();
    const d = A.lastDownload, lines = d ? d.text.split('\n') : [];
    step(7, '导出BDF');
    say('  BDF ' + (d && d.name) + ': ' + lines.filter(l => l.startsWith('GRID*')).length + ' GRID*, ' + lines.filter(l => l.startsWith('CHEXA')).length + ' CHEXA, ' + (d ? d.text.length : 0) + ' bytes');
    if (prm.clip) { document.getElementById('inClipAxis').value = '1'; document.getElementById('inClipAxis').dispatchEvent(new Event('change')); }
  };
  const near = (p, q, e) => V.dist(p, q) < (e || 1e-6);
  const vAt = q => +Object.keys(m.st.verts).find(id => near(m.vp(id), q));
  const setv = (id, v) => { document.getElementById(id).value = v; };
  S.tee = async function () {
    const rb = 0.35;
    await A.importBytes('bh_tee.step', Uint8Array.from(atob(window.BH_TEST_STEP['bh_tee.step']), c => c.charCodeAt(0)));
    if (step(1, '导入')) return;
    [['bx0', -2], ['by0', -.5], ['bz0', -.5], ['bx1', 2], ['by1', .5], ['bz1', .5]].forEach(([k, v]) => setv(k, v));
    A.OPS.opBlockBox();
    if (step(2, '主管建块')) return;
    for (const x of [-rb, rb]) {
      const k = [...m.derive().edges.keys()].find(k => { const [a, b] = BH.parseKey(k), pa = m.vp(a), pb = m.vp(b); return Math.abs(pa[1] - pb[1]) < 1e-9 && Math.abs(pa[2] - pb[2]) < 1e-9 && Math.min(pa[0], pb[0]) < x - 1e-9 && Math.max(pa[0], pb[0]) > x + 1e-9; });
      const [a, b] = BH.parseKey(k);
      A.clearSel(); A.toggleSel({ type: 'te', id: k, t: 0.5 });
      setv('inSplitT', (x - m.vp(a)[0]) / (m.vp(b)[0] - m.vp(a)[0]));
      A.OPS.opSplit();
      say('  ' + lastLog());
    }
    if (step(3, '两次切分')) return;
    A.clearSel();
    A.toggleSel({ type: 'tf', id: m.boundary().faces.find(k => near(faceCenter(k), [0, 0, 0.5])) });
    setv('inExtD', 1.5); setv('inExtN', 8); A.OPS.opExtrude();
    if (step(4, '拉伸出支管块')) return;
    A.clearSel();
    const curve = m.geom.curves.find(c => c.type === 'poly');
    const jv = [[-rb, -.5], [rb, -.5], [rb, .5], [-rb, .5]].map(([x, y]) => vAt([x, y, .5]));
    jv.forEach(v => A.toggleSel({ type: 'tv', id: v }));
    A.toggleSel({ type: 'gc', id: curve.id });
    A.OPS.opAssoc(); say('  ' + lastLog() + '  N' + jv[0] + ' -> ' + m.vp(jv[0]).map(x => x.toFixed(4)).join(','));
    A.clearSel();
    for (let i = 0; i < 4; i++) A.toggleSel({ type: 'te', id: BH.ekey(jv[i], jv[(i + 1) % 4]) });
    A.toggleSel({ type: 'gc', id: curve.id });
    A.OPS.opAssoc();
    if (step(5, '相贯线关联')) return;
    const isEnd = c => Math.abs(Math.abs(c[0]) - 2) < 1e-9 || Math.abs(c[2] - 2) < 1e-9;
    const cyl = ax => m.geom.surfaces.find(s => s.fit.type === 'cyl' && Math.abs(s.fit.a[ax]) > 0.99);
    const side = m.boundary().faces.filter(k => !isEnd(faceCenter(k)));
    for (const [ax, pred] of [[0, c => c[2] < 0.6], [2, c => c[2] >= 0.6]]) {
      A.clearSel();
      side.filter(k => pred(faceCenter(k))).forEach(k => A.toggleSel({ type: 'tf', id: k }));
      A.toggleSel({ type: 'gs', id: cyl(ax).id });
      A.OPS.opAssoc(); say('  ' + lastLog());
    }
    A.clearSel();
    if (step(6, '圆柱面关联')) return;
    Object.keys(m.st.blocks).forEach(b => A.toggleSel({ type: 'tb', id: +b }));
    m.boundary().faces.filter(k => isEnd(faceCenter(k))).forEach(k => A.toggleSel({ type: 'tf', id: k }));
    say('  picked: ' + A.sel.map(s => s.type + s.id).join(' '));
    setv('inOgK', 0.55); setv('inOgN', 4); A.OPS.opOgrid();
    A.clearSel();
    if (step(7, 'O型切分(3个端面排除)')) return;
    A.OPS.opMesh();
    document.querySelector('[data-show=tf]').click(); document.querySelector('[data-show=gs]').click();
    const mesh = m.mesh, h = BH.qualityHistogram(mesh, 10);
    step(8, '生成网格');
    say('  质量直方图 ≤0:' + h.neg + ' | ' + h.bins.join(' '));
    let dev = 0;
    for (const g of mesh.fgrid.values()) if (g.surf != null) { const f = m.geom.surfaces[g.surf].fit; for (const n of g.ids) { const p = [mesh.X[3 * n], mesh.X[3 * n + 1], mesh.X[3 * n + 2]], d = V.sub(p, f.o), r = V.len(V.sub(d, V.mul(f.a, V.dot(d, f.a)))); dev = Math.max(dev, Math.abs(r - f.r)); } }
    say('  壁面节点到圆柱面最大偏差 ' + dev.toExponential(2));
    { const cnt = {}; for (let e = 0; e < mesh.ne; e++) if (mesh.quality[e] <= 0) { const b = mesh.hexBlock[e]; cnt[b] = (cnt[b] || 0) + 1; } if (Object.keys(cnt).length) say('  NEG per block ' + JSON.stringify(cnt)); }
    if (prm.smooth) { setv('inSmooth', prm.smooth); A.OPS.opSmooth(); say('  ' + lastLog()); }
    if (prm.clip) { document.getElementById('inClipAxis').value = '1'; document.getElementById('inClipAxis').dispatchEvent(new Event('change')); }
    if (prm.bdf) { A.OPS.opBDF(); say('  ' + lastLog()); }
  };
  S.ops = async function () {
    const ok = (name, cond, info) => say((cond ? 'PASS ' : 'FAIL ') + name + '  [' + (info === undefined ? lastLog() : info) + ']');
    const nB = () => Object.keys(m.st.blocks).length, nV = () => Object.keys(m.st.verts).length;
    const edgesAlong = ax => [...m.derive().edges.keys()].filter(k => { const [a, b] = BH.parseKey(k), d = V.sub(m.vp(a), m.vp(b)); return Math.abs(d[ax]) > 1e-9 && [0, 1, 2].every(c => c === ax || Math.abs(d[c]) < 1e-9); });
    const pick = list => { A.clearSel(); list.forEach(s => A.toggleSel(s)); };
    const gid = id => document.getElementById(id);
    await A.importBytes('bh_hollow_box.step', Uint8Array.from(atob(window.BH_TEST_STEP['bh_hollow_box.step']), c => c.charCodeAt(0)));
    A.OPS.opBlockOnSolid();
    A.OPS.opAutoAll();
    ok('一键自动关联', lastLog().includes('顶点 8 / 边 12 / 面 6'));
    pick([{ type: 'te', id: edgesAlong(0)[0], t: 0.1 }]); setv('inEdgeN', 6); A.OPS.opEdgeN();
    ok('段数按层传播', edgesAlong(0).every(k => m.N(k) === 6) && edgesAlong(1).every(k => m.N(k) === 10), edgesAlong(0).map(k => m.N(k)).join(','));
    gid('inLaw').value = 'geo'; setv('inLawR', 1.5); A.OPS.opLaw();
    ok('等比分布(平行边同步)', Object.keys(m.st.eLaw).length === 4, Object.keys(m.st.eLaw).length + ' 条边带分布律');
    const from0 = m.st.eLaw[edgesAlong(0)[0]].from; A.OPS.opLawRev();
    ok('分布反向', m.st.eLaw[edgesAlong(0)[0]].from !== from0);
    for (const t of ['geo1', 'bigeo', 'hyp', 'beta', 'uni']) {
      gid('inLaw').value = t; setv('inLawS1', 0.02); setv('inLawS2', 0.05); A.OPS.opLaw();
      if (t === 'geo1') { const l = m.st.eLaw[edgesAlong(0)[0]]; ok('等比(首长)存成 geo + s1', l.type === 'geo' && l.s1 === 0.02 && l.r == null, JSON.stringify(l)); }
      if (t !== 'uni') { A.OPS.opMesh(); ok('分布律 ' + t + ' 网格', m.mesh && m.mesh.nneg === 0 && m.mesh.ne === 600); }
    }
    ok('恢复均匀', Object.keys(m.st.eLaw).length === 0);
    A.clearSel(); setv('inSize', 0.25); A.OPS.opSize();
    ok('按尺寸设段数', edgesAlong(0).every(k => m.N(k) === 4) && edgesAlong(2).every(k => m.N(k) === 4), edgesAlong(0).map(k => m.N(k)).join(','));
    pick([{ type: 'tf', id: m.boundary().faces.find(k => near(faceCenter(k), [1, .5, .5])) }]); setv('inExtD', 1); setv('inExtN', 3); A.OPS.opExtrude();
    ok('拉伸面', nB() === 2 && nV() === 12);
    pick([{ type: 'tb', id: Math.max(...Object.keys(m.st.blocks).map(Number)) }]); setv('inGroup', 'EXT'); A.OPS.opGroup(); A.OPS.opHide();
    ok('分组+隐藏', A.hidden.size === 1 && Object.values(m.st.blocks).some(b => b.g === 'EXT'), 'hidden ' + [...A.hidden]);
    A.OPS.opShowAll();
    pick([{ type: 'tb', id: Math.max(...Object.keys(m.st.blocks).map(Number)) }]); A.OPS.opDelete();
    ok('删除块', nB() === 1 && nV() === 8);
    [['bx0', 1], ['by0', 0], ['bz0', 0], ['bx1', 2], ['by1', 1], ['bz1', 1]].forEach(([k, v]) => setv(k, v)); A.OPS.opBlockBox();
    ok('第二个块(未粘合)', nB() === 2 && nV() === 16);
    A.clearSel(); setv('inGlueTol', '1e-6'); A.OPS.opGlue();
    ok('粘合重合顶点', nV() === 12 && lastLog().includes('4 对'));
    A.OPS.opMesh(); ok('粘合后网格共形', m.mesh && m.mesh.nneg === 0, m.mesh && (m.mesh.ne + ' hex ' + m.mesh.nn + ' nodes'));
    [['bx0', 3], ['bx1', 4]].forEach(([k, v]) => setv(k, v)); A.OPS.opBlockBox();
    const loopAt = x => { const f = m.boundary().faces.find(k => near(faceCenter(k), [x, .5, .5])); return m.derive().faces.get(f).loop; };
    const la = loopAt(2), lb = la.map(v => vAt([3, m.vp(v)[1], m.vp(v)[2]]));
    pick(la.concat(lb).map(v => ({ type: 'tv', id: v }))); A.OPS.opBlock8();
    ok('由8顶点建块(桥接)', nB() === 4);
    A.OPS.opMesh(); ok('4 块网格', m.mesh && m.mesh.nneg === 0, m.mesh && (m.mesh.ne + ' hex qmin ' + m.mesh.qmin.toFixed(3)));
    const v0 = vAt([4, 1, 1]), v1 = vAt([4, 0, 1]);
    pick([{ type: 'tv', id: v0 }, { type: 'tv', id: v1 }]); A.OPS.opMerge2();
    ok('同块顶点合并被拒绝(不支持退化块)', lastLog().includes('退化'));
    pick([{ type: 'tv', id: v0 }]); gid('ckX').checked = true; setv('inVX', 4.3); setv('inVY', 1.2); setv('inVZ', 0.9); A.OPS.opSetCoord();
    ok('改坐标', near(m.vp(v0), [4.3, 1.2, 0.9]));
    pick([vAt([3, 0, 0]), vAt([4, 0, 0]), v0].map(v => ({ type: 'tv', id: v }))); A.OPS.opAlign();
    ok('对齐', Math.abs(m.vp(v0)[1]) < 1e-9 && Math.abs(m.vp(v0)[2]) < 1e-9, m.vp(v0).join(','));
    gid('btnUndo').click(); gid('btnUndo').click();
    ok('撤销2步', near(m.vp(v0), [4, 1, 1]), m.vp(v0).join(','));
    A.clearSel(); gid('ckDrag').checked = true;
    {
      const s = A.toScreen(m.vp(v0)), r = cv.getBoundingClientRect();
      const ev = (t, dx) => cv.dispatchEvent(new PointerEvent(t, { clientX: r.left + s[0] + dx, clientY: r.top + s[1], button: 0, bubbles: true, pointerId: 1 }));
      ev('pointerdown', 0); ev('pointermove', 20); ev('pointermove', 40); ev('pointerup', 40);
    }
    gid('ckDrag').checked = false;
    ok('拖动顶点', V.dist(m.vp(v0), [4, 1, 1]) > 1e-3 && lastLog().includes('拖动顶点'), m.vp(v0).map(x => x.toFixed(3)).join(','));
    gid('btnUndo').click();
    A.clearSel(); setv('inTx', 1); A.OPS.opTranslate(); ok('平移', !!vAt([5, 1, 1]));
    setv('inRotAng', 90); A.OPS.opRotate(); ok('旋转 Z 90°', !!vAt([-1, 5, 1]));
    setv('inScale', 2); A.OPS.opScale(); ok('缩放 ×2', !!vAt([-2, 10, 2]));
    A.OPS.opMirror(); ok('镜像 X=0', !!vAt([2, 10, 2]));
    A.OPS.opMesh(); ok('变换后网格有效', m.mesh && m.mesh.nneg === 0 && m.mesh.qmin > 0.99, m.mesh && ('qmin ' + m.mesh.qmin.toFixed(3)));
    const ne = m.mesh.ne;
    A.OPS.opSmooth(); ok('光顺', m.mesh.nneg === 0);
    setv('inQThr', 0.5); A.OPS.opQThr(); gid('inColor').value = 'b'; gid('inColor').dispatchEvent(new Event('change'));
    A.OPS.opVTK(); ok('导出 VTK', A.lastDownload.name === 'blockhex.vtk' && A.lastDownload.text.includes('CELL_TYPES ' + ne));
    A.OPS.opBDF(); ok('导出 BDF', A.lastDownload.text.split('\n').filter(l => l.startsWith('PSOLID')).length >= 1);
    A.OPS.opMSH(); ok('导出 Fluent MSH', A.lastDownload.name === 'blockhex.msh' && A.lastDownload.text.startsWith('(0 "BlockHex') && /^\(45 \(\d+ wall wall\)\(\)\)$/m.test(A.lastDownload.text) && /个单元.*边界 wall:wall/.test(lastLog()), lastLog());
    A.OPS.opCGNS(); ok('导出 CGNS', A.lastDownload.name === 'blockhex.cgns' && A.lastDownload.text instanceof Uint8Array && String.fromCharCode.apply(null, A.lastDownload.text.subarray(4, 32)) === 'ADF Database Version A02011>', lastLog());
    const sess = JSON.stringify(Object.assign(m.toJSON(), { hidden: [] })), nb0 = nB(), nv0 = nV();
    m.loadState({ verts: {}, blocks: {}, eN: {}, eLaw: {}, eA: {}, fA: {}, nv: 1, nb: 1, defN: 10 }); A.refreshAll();
    await A.loadSession(sess);
    ok('会话保存/读取', nB() === nb0 && nV() === nv0 && m.geom.surfaces.length === 7);
    A.OPS.opMesh(); ok('读回后网格一致', m.mesh && m.mesh.ne === ne, m.mesh && m.mesh.ne + ' vs ' + ne);
    {
      // edge shape buttons: a boundary edge associated with a surface becomes smooth (with its parallel edges), then back
      // a free edge between two points of a cylinder patch, associated with it
      const cyl = m.geom.surfaces.find(q => q.fit.type === 'cyl'), ne0 = m.mesh && m.mesh.ne;
      const triC = o => BH.surfProject(cyl, [0, 1, 2].map(d => (cyl.tri[o + d] + cyl.tri[o + 3 + d] + cyl.tri[o + 6 + d]) / 3));
      const nt = cyl ? cyl.tri.length / 9 : 0, en = cyl && A.api.edge(A.api.vertex(triC(0)), A.api.vertex(triC(9 * Math.floor(nt / 5)))), se = en && en.slice(1).replace('-', '_');
      if (se && cyl) {
        A.api.associate('E' + se.replace('_', '-'), 'S' + cyl.id, false);
        document.getElementById('ckShapePar').checked = true;
        document.getElementById('selEdgeShape').value = 'section';
        pick([{ type: 'te', id: se }]); A.OPS.opEdgeShape();
        const nsm = Object.keys(m.st.eShape).length;
        ok('边形状：平面交线（平行边同步）', m.st.eShape[se] === 'section' && nsm >= 1 && m.edgePolyline(se, 8).length === 9 && /平面交线：\d+ 条边/.test(lastLog()));
        A.OPS.opMesh(); ok('设了形状后网格可生成', m.mesh && m.mesh.ne === ne0, m.mesh && m.mesh.ne + ' / ' + m.mesh.nneg);
        const sess2 = JSON.stringify(Object.assign(m.toJSON(), { hidden: [] }));
        document.getElementById('selEdgeShape').value = 'smooth';
        const errs0 = document.querySelectorAll('#log .err').length;
        pick([{ type: 'te', id: se }]); A.OPS.opEdgeShape();
        ok('边形状：光顺算不出来时报错并保持原样', document.querySelectorAll('#log .err').length === errs0 + 1 && m.st.eShape[se] === 'section' && /算不出来|不能设成/.test(lastLog()));
        document.getElementById('selEdgeShape').value = 'chord';
        pick([{ type: 'te', id: se }]); A.OPS.opEdgeShape();
        ok('边恢复默认', Object.keys(m.st.eShape).length === 0 && m.edgeTangents(se) === null);
        await A.loadSession(sess2); ok('会话带回边的形状', Object.keys(m.st.eShape).length === nsm);
        pick([{ type: 'te', id: se }]); A.OPS.opEdgeShape(); A.api.deleteEntities([en]); A.OPS.opMesh();
      } else ok('边光顺：有边界边和圆柱面', false);
    }
    pick([{ type: 'tf', id: m.boundary().faces[0] }]); A.OPS.opUnassoc(); ok('取消关联', !lastLog().includes('错误'));
    A.OPS.opClearGeom(); ok('清空几何', m.geom.surfaces.length === 0);
    say('errors in log: ' + document.querySelectorAll('#log .err').length + ' (预期 2：退化合并被拒绝、光顺算不出来)');
  };
  S.nav = async function () {
    const ok = (name, cond, info) => say((cond ? 'PASS ' : 'FAIL ') + name + '  [' + (info === undefined ? lastLog() : info) + ']');
    const r = () => cv.getBoundingClientRect();
    const ev = (t, x, y, o) => cv.dispatchEvent(new PointerEvent(t, Object.assign({ clientX: r().left + x, clientY: r().top + y, button: 0, bubbles: true, pointerId: 1 }, o || {})));
    // real File through the drop handler
    const bytes = Uint8Array.from(atob(window.BH_TEST_STEP['bh_hollow_box.step']), c => c.charCodeAt(0));
    const dt = new DataTransfer(); dt.items.add(new File([bytes], 'dropped_box.step'));
    document.getElementById('view').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    for (let i = 0; i < 200 && !m.geom.solids.length; i++) await new Promise(res => setTimeout(res, 50));
    ok('拖放文件导入', m.geom.solids.length === 1 && m.geom.solids[0].file === 'dropped_box.step');
    A.OPS.opBlockOnSolid();
    const q0 = A.cam.q.clone();
    ev('pointerdown', 600, 400); ev('pointermove', 660, 430); ev('pointermove', 720, 450); ev('pointerup', 720, 450);
    ok('左键拖动旋转', Math.abs(q0.dot(A.cam.q)) < 0.9999 && A.sel.length === 0, 'q·q0=' + q0.dot(A.cam.q).toFixed(4));
    const t0 = A.cam.target.clone();
    ev('pointerdown', 600, 400, { button: 2 }); ev('pointermove', 650, 420, { button: 2 }); ev('pointerup', 650, 420, { button: 2 });
    ok('右键拖动平移', t0.distanceTo(A.cam.target) > 1e-3, 'Δ=' + t0.distanceTo(A.cam.target).toFixed(4));
    const z0 = A.cam.zoom;
    cv.dispatchEvent(new WheelEvent('wheel', { clientX: r().left + 600, clientY: r().top + 400, deltaY: -300, bubbles: true, cancelable: true }));
    ok('滚轮缩放', A.cam.zoom < z0, z0.toFixed(3) + ' -> ' + A.cam.zoom.toFixed(3));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }));
    ok('F 适应窗口', Math.abs(A.cam.zoom - z0) < 1e-9);
    // click-pick a vertex, an edge and a face with the default filters
    const v = +Object.keys(m.st.verts)[0];
    click(m.vp(v));
    ok('点选顶点', A.sel.length === 1 && A.sel[0].type === 'tv' && A.sel[0].id === v, A.sel.map(s => s.type + s.id).join(' '));
    const visibleEdge = [...m.derive().edges.keys()].map(k => { const [a, b] = BH.parseKey(k); return { k, p: V.lerp(m.vp(a), m.vp(b), 0.3) }; });
    click(visibleEdge[0].p);
    ok('点选边并记录位置', A.sel.length === 2 && A.sel[1].type === 'te' && Math.abs(parseFloat(document.getElementById('inSplitT').value) - 0.3) < 0.02 || Math.abs(parseFloat(document.getElementById('inSplitT').value) - 0.7) < 0.02, A.sel.map(s => s.type + s.id).join(' ') + ' 比例=' + document.getElementById('inSplitT').value);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    ok('Esc 清空', A.sel.length === 0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '4' })); window.dispatchEvent(new KeyboardEvent('keydown', { key: '3' }));
    ok('数字键切换过滤器', A.filt.tb === true && A.filt.tf === false);
    click([0.5, 0.5, 0.5]);
    ok('点选块', A.sel.length === 1 && A.sel[0].type === 'tb', A.sel.map(s => s.type + s.id).join(' '));
    click([0.5, 0.5, 0.5]);
    ok('再点一次取消', A.sel.length === 0);
    ev('pointerdown', 5, 880); ev('pointerup', 5, 880);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '3' })); window.dispatchEvent(new KeyboardEvent('keydown', { key: '6' }));
    A.setView('iso');
    click(m.geom.curves.find(c => c.type === 'circle').pts[3]);
    click(V.lerp(m.vp(v), m.vp(BH.parseKey(visibleEdge[0].k).find(x => x !== v) || v), 0.5));
    click(m.vp(v));
    say('  selection for screenshot: ' + A.sel.map(s => s.type + s.id).join(' '));
    document.querySelector('[data-tab=block]').click();
    ok('切换到分块面板', !document.querySelector('[data-panel=block]').hidden && document.querySelector('[data-panel=geom]').hidden);
  };
  S.script = async function () {
    const name = decodeURIComponent(prm.name), code = window.BH_SCRIPTS[name];
    if (!code) { say('no script ' + name + ' in ' + Object.keys(window.BH_SCRIPTS).join(' | ')); return; }
    document.querySelector('[data-tab=script]').click();
    document.getElementById('scriptText').value = code;
    const ok = await A.runScript(code);
    say('SCRIPT ' + name + (ok ? ' OK' : ' FAILED') + ' -> ' + lastLog());
    say(document.getElementById('scriptOut').textContent);
    const sum = mesh => { let s = 0; for (let i = 0; i < mesh.X.length; i++) s += mesh.X[i] * ((i % 7) + 1); return mesh.nn + '/' + mesh.ne + '/' + s.toPrecision(12); };
    const bdf = A.lastDownload;
    if (prm.bdf && bdf) { const p2 = document.createElement('pre'); p2.id = 'bdf'; p2.style.display = 'none'; p2.textContent = bdf.name + '\n' + bdf.text; document.body.appendChild(p2); }
    if (m.mesh && prm.cfd) {
      // for tests/check_cfd.sh: the Fluent mesh and the CGNS file of the mesh, read there by independent tools
      const c = BH.cfdMesh(m, {}), u8 = BH.cgnsBytes(c), p3 = document.createElement('pre');
      let b = ''; for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      p3.id = 'cfd'; p3.style.display = 'none';
      p3.textContent = JSON.stringify({ [name.replace(/\.js$/, '')]: { msh: BH.mshText(c), cgns: btoa(b), cells: c.summary.cells, nodes: c.summary.nodes, faces: c.summary.faces, boundaries: c.summary.boundaries.length } });
      document.body.appendChild(p3);
      say('CFD ' + JSON.stringify(c.summary));
    }
    if (m.mesh && prm.neg) {
      const cnt = {};
      for (let e = 0; e < m.mesh.ne; e++) if (m.mesh.quality[e] <= 0) { const b = m.mesh.hexBlock[e]; cnt[b] = (cnt[b] || 0) + 1; }
      say('NEG per block ' + JSON.stringify(cnt));
      if (prm.worst) {
        // the worst elements: quality, block, centre (to find where a script produces bad cells)
        const M = m.mesh, nn = M.hex.length / M.ne, ord = Array.from({ length: M.ne }, (_, e) => e).sort((a, b) => M.quality[a] - M.quality[b]).slice(0, +prm.worst);
        for (const e of ord) {
          const c = [0, 0, 0];
          for (let k = 0; k < nn; k++) for (let d = 0; d < 3; d++) c[d] += M.X[3 * M.hex[nn * e + k] + d] / nn;
          say('WORST q=' + M.quality[e].toFixed(3) + ' B' + M.hexBlock[e] + ' at ' + c.map(x => x.toFixed(1)).join(','));
        }
      }
    }
    if (m.mesh && prm.replay) {
      // replay what the recorder captured and compare the meshes
      const s1 = sum(m.mesh), recd = A.api.recorded.join('\n');
      await A.runScript(recd);
      say('REPLAY of ' + recd.split('\n').length + ' recorded lines: ' + (m.mesh && sum(m.mesh) === s1 ? 'IDENTICAL mesh' : 'DIFFERENT') + '  ' + s1 + ' vs ' + (m.mesh ? sum(m.mesh) : 'no mesh'));
    }
    if (m.mesh) say('QUALITY PANEL ' + document.getElementById('qualText').textContent.split('\n').slice(3).join(' ').replace(/\s+/g, ' '));
    if (m.mesh && prm.curvedev) {
      // mesh nodes of the block edges associated with a geometric curve: largest distance to that curve
      let dev = 0, nn = 0, ne = 0;
      for (const [k, ids] of m.mesh.egrid) {
        const as = m.st.eA[k];
        if (!as || as.t !== 'C') continue;
        ne++;
        for (const id of ids) { nn++; dev = Math.max(dev, BH.curveProject(m.geom.curves[as.id], [m.mesh.X[3 * id], m.mesh.X[3 * id + 1], m.mesh.X[3 * id + 2]]).d); }
      }
      say('CURVEDEV ' + ne + ' edges on ' + new Set(Object.values(m.st.eA).filter(x => x.t === 'C').map(x => x.id)).size + ' curves, ' + nn + ' nodes, max distance ' + dev.toExponential(2));
    }
    if (prm.step != null) A.showStep(+prm.step);
    if (prm.hide) { document.querySelector('[data-show=tf]').click(); document.querySelector('[data-show=gs]').click(); }
    if (prm.tab) document.querySelector('[data-tab=' + prm.tab + ']').click();
    if (prm.view) A.setView(prm.view);
    if (prm.clip) { document.getElementById('inClipAxis').value = prm.clip; document.getElementById('inClipAxis').dispatchEvent(new Event('change')); }
  };
  S.play = async function () {
    const ok = (name, cond, info) => say((cond ? 'PASS ' : 'FAIL ') + name + '  [' + info + ']');
    const name = decodeURIComponent(prm.name);
    await A.runScript(window.BH_SCRIPTS[name]);
    const sum = mesh => { let s = 0; for (let i = 0; i < mesh.X.length; i++) s += mesh.X[i] * ((i % 7) + 1); return mesh.nn + '/' + mesh.ne + '/' + s.toPrecision(12); };
    const P = A.play, n = P.steps.length, s1 = sum(m.mesh), st1 = JSON.stringify(m.st);
    {
      const qt = document.getElementById('qualText').textContent, d = A.api.surfaceDeviation(), mt = /到几何面最大距离 (\S+)\n\s*(\d+) 个边界节点，(\S+)/.exec(qt);
      ok('质量面板显示边界节点到几何面的最大距离', !!mt && Math.abs(parseFloat(mt[1]) - d.max) <= 0.01 * d.max + 1e-12 && +mt[2] === d.nodes && d.nodes > 0 && mt[3] === (d.exact ? '按原始几何' : '自由曲面按三角网格'), qt.split('\n').slice(3).join(' ').replace(/\s+/g, ' '));
    }
    ok('每条录制命令一个快照', n === A.api.recorded.length && !document.getElementById('playbar').hidden, n + ' 步 / ' + A.api.recorded.length + ' 行');
    const rows = [];
    for (let i = 0; i < n; i++) {
      A.showStep(i);
      rows.push((i + 1) + ' ' + P.steps[i].name + ' 块' + Object.keys(m.st.blocks).length + ' 高亮(边' + P.diff.lines.length + ' 点' + P.diff.pts.length + ' 面' + P.diff.quads.length + ')' + (m.mesh ? ' 网格' + m.mesh.ne : ''));
    }
    say(rows.join('\n'));
    ok('走到末步后状态与网格和回放前一致', JSON.stringify(m.st) === st1 && sum(m.mesh) === s1, sum(m.mesh));
    A.showStep(3);
    const nb3 = Object.keys(m.st.blocks).length;
    A.OPS.opMesh();
    ok('查看旧步骤时操作被拦住', lastLog().includes('回放') && !m.mesh && P.steps.length === n, lastLog());
    document.getElementById('pbNext').click();
    ok('下一步按钮', P.idx === 4, 'idx ' + P.idx);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    ok('方向键上一步', P.idx === 3, 'idx ' + P.idx);
    document.getElementById('pbCont').click();
    ok('从此步继续', P.steps.length === 4 && A.api.recorded.length === 4 && Object.keys(m.st.blocks).length === nb3, P.steps.length + ' 步，块 ' + nb3);
    A.OPS.opMesh();
    ok('继续后可以操作', !!m.mesh && P.steps.length === 5, lastLog());
    const sA = sum(m.mesh);
    await A.runScript('bh.reset();\n' + A.api.recorded.join('\n'));
    ok('截断后的录制可重放', !!m.mesh && sum(m.mesh) === sA, sum(m.mesh) + ' vs ' + sA);
  };
  // composite geometry: joinSurfaces / joinCurves (Magix3D CommandJoinSurfaces / CommandJoinCurves)
  S.join = async function () {
    const ok = (name, cond, info) => say((cond ? 'PASS ' : 'FAIL ') + name + '  [' + info + ']');
    const api = A.api;
    await api.importStep('pipetee.stp');
    const ns = api.surfaces().length, nc = api.curves().length;
    const halves = api.surfaces({ type: 'cyl', axis: 'y' }), main = api.surfaces({ type: 'cyl', axis: 'z' });
    api.block([-40, 100, -40], [40, 200, 40]);
    const f = api.faceAt([0, 150, 40]);
    api.associate(f, halves.find(h => api.center(h)[2] > 0), false);
    const seams = api.curves(i => halves.every(h => i.surfaces.includes(h)));
    // the composite must project like the half that is hit (each half keeps its own fitted cylinder)
    const probe = Array.from({ length: 64 }, (_, k) => [43 * Math.cos((k + 0.5) * Math.PI / 32), 150, 43 * Math.sin((k + 0.5) * Math.PI / 32)]);
    const before = probe.map(p => halves.map(h => api.closestOn(h, p).p));
    const Sj = api.joinSurfaces(halves), info = api.surfaceInfo(Sj);
    let pdev = 0;
    probe.forEach((p, k) => { const q = api.closestOn(Sj, p).p; pdev = Math.max(pdev, Math.min(...before[k].map(b => V.dist(b, q))), Math.abs(Math.hypot(q[0], q[2]) - 40) - 1e-2); });
    ok('合并两个半圆柱面', api.surfaces().length === ns - 1 && info.parts.join() === halves.join() && pdev < 1e-9, Sj + ' ' + info.type + ' 由 ' + info.parts.join() + '，与合并前各半面解析投影的差 ' + pdev.toExponential(2));
    ok('两面之间的接缝线随之消失', seams.length === 2 && api.curves().length === nc - 2, seams.join() + '，线 ' + nc + ' → ' + api.curves().length);
    ok('原有关联转到合并面', api.assoc(f) === Sj, api.assoc(f));
    let err = '';
    try { api.associate(f, halves[0], false); } catch (e) { err = e.message; }
    ok('被合并的面不能再当目标', err.includes('已被合并'), err);
    const ic = api.curves(i => i.surfaces.includes(Sj) && i.surfaces.some(x => main.includes(x)));
    let pre = 0;
    for (const c of ic) for (let k = 0; k <= 32; k++) { const q = api.curvePoint(c, k / 32); pre = Math.max(pre, Math.abs(Math.hypot(q[0], q[1]) - 50), Math.abs(Math.hypot(q[0], q[2]) - 40)); }
    const Cj = api.joinCurves(ic), ci = api.curveInfo(Cj);
    ok('合并两段相贯线', ic.length === 2 && ci.closed && api.curves().length === nc - 3, Cj + ' 闭合=' + ci.closed + ' 长 ' + ci.length.toFixed(3) + ' 由 ' + ci.parts.join());
    let dmax = 0;
    for (let k = 0; k < 64; k++) { const q = api.curvePoint(Cj, k / 64); dmax = Math.max(dmax, Math.abs(Math.hypot(q[0], q[1]) - 50), Math.abs(Math.hypot(q[0], q[2]) - 40)); }
    const pr = api.closestOn(Cj, [45, 35, 1]);
    ok('合并线上的点仍在两个圆柱面上', dmax < 1e-2 && dmax <= pre + 1e-9 && Math.abs(Math.hypot(pr.p[0], pr.p[1]) - 50) < 1e-2 && Math.abs(Math.hypot(pr.p[0], pr.p[2]) - 40) < 1e-2, '到名义半径 50 / 40 的最大偏差 ' + dmax.toExponential(2) + '（合并前 ' + pre.toExponential(2) + '）');
    err = '';
    try { api.joinCurves([api.curveAt([50, 0, -450]), api.curveAt([50, 0, 250])]); } catch (e) { err = e.message; }
    ok('不相连的线不能合并', err.includes('没有首尾相连'), err);
    A.clearSel(); main.forEach(x => A.toggleSel({ type: 'gs', id: +x.slice(1) }));
    A.OPS.opJoinGeom();
    ok('界面按钮合并所选几何面', lastLog().includes('2 个面') && api.surfaces().length === ns - 2 && A.sel.length === 0, lastLog());
    const nAll = m.geom.surfaces.length, joins = m.joins.length;
    await A.loadSession(JSON.stringify(m.toJSON()));
    ok('会话重开后合并和关联都还在', m.geom.surfaces.length === nAll && m.joins.length === joins && api.surfaces().length === ns - 2 && api.assoc(f) === Sj && api.surfaceInfo(Sj).parts.length === 2, '面 ' + m.geom.surfaces.length + '，合并 ' + m.joins.length + '，关联 ' + api.assoc(f));
  };
  S.uirec = async function () {
    // drive the UI (S.hollow), then replay the recorded script from scratch
    await S.hollow();
    const sum = mesh => { let s = 0; for (let i = 0; i < mesh.X.length; i++) s += mesh.X[i] * ((i % 7) + 1); return mesh.nn + '/' + mesh.ne + '/' + s.toPrecision(12); };
    const s1 = sum(m.mesh);
    document.getElementById('btnRecCopy').click();
    const code = document.getElementById('scriptText').value;
    say('RECORDED:\n' + code);
    const ok = await A.runScript(code);
    say('UI-RECORD REPLAY ' + (ok && m.mesh && sum(m.mesh) === s1 ? 'IDENTICAL mesh' : 'DIFFERENT') + '  ' + s1 + ' vs ' + (m.mesh ? sum(m.mesh) : 'no mesh'));
  };
  // block editing through the UI buttons; #auto=edit&until=<n> stops after stage n (for screenshots)
  S.edit = async function () {
    const ok = (name, cond, info) => say((cond ? 'PASS ' : 'FAIL ') + name + '  [' + (info === undefined ? lastLog() : info) + ']');
    const nB = () => Object.keys(m.st.blocks).length, nV = () => Object.keys(m.st.verts).length;
    const gid = id => document.getElementById(id), api = A.api;
    const TYPE = { N: 'tv', E: 'te', F: 'tf', B: 'tb', P: 'gp', C: 'gc', S: 'gs', V: 'gv' };
    const selOf = n => ({ type: TYPE[n[0]], id: /[EF]/.test(n[0]) ? n.slice(1).replace(/-/g, '_') : +n.slice(1) });
    const P = names => { A.clearSel(); names.forEach(n => A.toggleSel(selOf(n))); };
    const box = (a, b) => { ['bx0', 'by0', 'bz0'].forEach((id, i) => setv(id, a[i])); ['bx1', 'by1', 'bz1'].forEach((id, i) => setv(id, b[i])); A.OPS.opBlockBox(); };
    const kinds = () => { const c = { hex: 0, penta: 0, pyr: 0, bad: 0 }; for (let e = 0; e < m.mesh.ne; e++) { const s = BH.elemShape(m.mesh, e); c[s ? s.type : 'bad']++; } return c; };
    const stage = n => { A.clearSel(); A.setView('iso'); A.setView('fit'); return prm.until && +prm.until === n; };

    // 1 O-grid blocks on a cylinder
    await api.importStep('bh_cyl.step');
    P(['V0']); gid('selSolidMode').value = 'ogrid'; setv('inOgK', 0.5); setv('inOgN', 10); A.OPS.opBlockOnSolid();
    ok('圆柱体 O 型建块', nB() === 5);
    A.OPS.opMesh();
    ok('圆柱 O 型网格与 Magix3D 同规模 5000 / 5731', m.mesh && m.mesh.ne === 5000 && m.mesh.nn === 5731 && m.mesh.nneg === 0);
    if (stage(1)) return;

    // 2 selective split, extend, fuse, unrefine
    api.reset(); setv('inDefN', 4); A.OPS.opDefN();
    box([0, 0, 0], [1, 1, 1]);
    P([api.faceAt([1, .5, .5])]); setv('inExtD', 1); setv('inExtN', 4); A.OPS.opExtrude();
    gid('ckSplitOnly').checked = true; P(['B1', api.edgeAt([0, .5, 0])]); setv('inSplitT', 0.5); A.OPS.opSplit(); gid('ckSplitOnly').checked = false;
    ok('只切所选块：相邻块不切', nB() === 3 && Object.keys(m.st.chain).length === 2 && Object.keys(m.st.tile).length === 1, nB() + ' 块');
    A.clearSel(); A.OPS.opMesh();
    ok('复合面两侧网格共形 128 / 225', m.mesh && m.mesh.ne === 128 && m.mesh.nn === 225 && m.mesh.nneg === 0);
    if (stage(2)) return;
    P(['B2', api.chainOf('N2', 'N3')[1]]); A.OPS.opExtend();
    ok('延伸切分', nB() === 4 && Object.keys(m.st.chain).length === 0);
    P([api.blockAt([1.5, .25, .5]), api.blockAt([1.5, .75, .5])]); A.OPS.opFuseBlocks();
    ok('合并两个块', nB() === 3 && Object.keys(m.st.tile).length === 4);
    P([api.blockAt([1.5, .5, .5]), api.edgeAt([1.5, 0, 0])]); setv('inUnref', 2); A.OPS.opUnrefine(); A.clearSel(); A.OPS.opMesh();
    ok('反细化后网格 64 + 32', m.mesh && m.mesh.ne === 96 && m.mesh.nneg === 0);
    P(['B1', 'N1', api.edgeAt([0, 0, .5])]); setv('inGroup', 'GA'); A.OPS.opGroupAdd();
    ok('加入分组（块 / 顶点 / 边）', (api.groups().GA || []).length === 3, JSON.stringify(api.groups()));
    P(['N1']); A.OPS.opGroupDel();
    ok('移出分组', api.groups().GA.length === 2);
    P(['B1']); setv('inCpZ', 3); A.OPS.opCopy();
    ok('复制块', nB() === 4);
    P([api.blockAt([.5, .25, 3.5])]); setv('inGroup', 'OUT'); A.OPS.opExtract(); setv('inGroup', 'PART1');
    ok('提取块', nB() === 4 && api.groups().OUT.length === 1);
    P([api.vertexAt([0, 0, 3])]); gid('ckKeepLower').checked = true; A.OPS.opDelete(); gid('ckKeepLower').checked = false;
    ok('删除顶点（保留低维实体）', nB() === 3 && api.faces2D().length === 3, nB() + ' 块 ' + api.faces2D().length + ' 个二维面');

    // 3 degenerate block, custom rotation, hole
    api.reset(); setv('inDefN', 4); A.OPS.opDefN();
    box([0, 0, 0], [1, 1, 1]);
    P([api.edgeAt([0, 0, .5]), api.edgeAt([1, 0, .5])]); A.OPS.opFuseEdges();
    ok('同块内合并两条边 → 三棱柱块', nB() === 1 && nV() === 6);
    A.OPS.opMesh();
    ok('三棱柱块网格 48 六面体 + 16 五面体', m.mesh && m.mesh.nneg === 0 && kinds().penta === 16 && kinds().hex === 48, JSON.stringify(m.mesh ? kinds() : {}));
    A.OPS.opBDF();
    ok('BDF 含 CPENTA', A.lastDownload && (A.lastDownload.text.match(/^CPENTA/gm) || []).length === 16 && lastLog().includes('16 CPENTA'));
    if (stage(3)) return;
    gid('inRotAxis').selectedIndex = 3; setv('inRotDir', '0 0 1'); setv('inCenter', '1 0 0'); setv('inRotAng', 90); A.clearSel(); A.OPS.opRotate(); setv('inCenter', '0 0 0'); gid('inRotAxis').selectedIndex = 2;
    ok('绕过指定点的自定义轴旋转', !!vAt([1, -1, 0]) && !!vAt([0, -1, 0]) && !vAt([1, 1, 0]), Object.values(m.st.verts).map(v => v.p.map(x => +x.toFixed(3)).join(',')).join(' | '));
    api.reset(); box([0, 0, 0], [2, 1, 1]);
    P([api.edgeAt([1, 0, 0])]); setv('inSplitT', 0.5); A.OPS.opSplit();
    P([api.faceAt([1, .5, .5])]); A.OPS.opInsertHole();
    ok('插入孔', nV() === 16);

    // 4 vertex dragging locked on an axis
    api.reset(); box([0, 0, 0], [1, 1, 1]); A.setView('iso'); A.setView('fit');
    gid('ckDrag').checked = true; gid('selDragAxis').value = '0';
    const v8 = vAt([1, 1, 1]), s = A.toScreen(m.vp(v8)), r = cv.getBoundingClientRect();
    const ev = (t, dx, dy) => cv.dispatchEvent(new PointerEvent(t, { clientX: r.left + s[0] + dx, clientY: r.top + s[1] + dy, button: 0, bubbles: true, pointerId: 1 }));
    ev('pointerdown', 0, 0); ev('pointermove', 40, 25); ev('pointerup', 40, 25);
    gid('ckDrag').checked = false; gid('selDragAxis').value = '-1';
    const q = m.vp(v8);
    ok('拖动顶点锁定 X 方向', Math.abs(q[0] - 1) > 1e-3 && Math.abs(q[1] - 1) < 1e-12 && Math.abs(q[2] - 1) < 1e-12, q.map(x => +x.toFixed(4)).join(','));

    // 5 2D faces, revolution
    api.reset(); setv('inDefN', 4); A.OPS.opDefN();
    for (const p of [[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]]) { setv('inVX', p[0]); setv('inVY', p[1]); setv('inVZ', p[2]); A.clearSel(); A.OPS.opVertex(); }
    ok('创建 4 个独立顶点', nV() === 4);
    P(['N1', 'N2', 'N3', 'N4']); A.OPS.opFace();
    ok('由 4 个顶点创建二维面', api.faces2D().length === 1);
    P([api.edgeAt([0, .5, 0])]); setv('inSplitT', 0.5); A.OPS.opSplit();
    ok('二维面切分', api.faces2D().length === 2);
    P([api.edgeAt([1, .5, 0])]); gid('selRevol').value = 'half'; setv('inRevK', 1); A.OPS.opRevolve();
    ok('半圈旋转：3 个扇区块 + 1 个中心块', nB() === 4 && api.faces2D().length === 0);
    A.OPS.opMesh();
    ok('旋转块网格无负体积', m.mesh && m.mesh.nneg === 0 && m.mesh.ne > 0, m.mesh ? m.mesh.ne + ' 六面体，最小质量 ' + m.mesh.qmin.toFixed(3) : '');
    if (stage(4)) return;

    // 6 the recorded script replays to the same result
    const sum = mesh => { let t = 0; for (let i = 0; i < mesh.X.length; i++) t += mesh.X[i] * ((i % 7) + 1); return mesh.nn + '/' + mesh.ne + '/' + t.toPrecision(12); };
    const s1 = sum(m.mesh);
    gid('btnRecCopy').click();
    const good = await A.runScript(gid('scriptText').value);
    ok('界面录制的脚本重放结果一致', good && m.mesh && sum(m.mesh) === s1, s1 + ' vs ' + (m.mesh ? sum(m.mesh) : '无网格'));
    ok('回放步骤数 = 录制行数', A.play.steps.length === api.recorded.length, A.play.steps.length + ' 步');
  };
  // a running script shows every command: BH.steppable lets the script wait, host.tick draws and reports the step
  S.live = async function () {
    const ok = (name, cond, info) => say((cond ? 'PASS ' : 'FAIL ') + name + '  [' + info + ']');
    const gid = id => document.getElementById(id);
    // 1 the rewriting of the script text
    const names = ['split', 'mesh', 'ogrid', 'deleteBlocks'], st = c => BH.steppable(c, names);
    const Y = c => 'bh._keep(' + c + ', await bh._yield())';
    let c = 'const a = bh.split(e, 0.5)[0];\nbh.mesh();';
    ok('顶层命令改成可等待', st(c) === 'const a = ' + Y('bh.split(e, 0.5)') + '[0];\n' + Y('bh.mesh()') + ';', st(c));
    c = 'bh.deleteBlocks(bh.ogrid(b).inner);';
    ok('嵌套的命令各自等待', st(c) === Y('bh.deleteBlocks(' + Y('bh.ogrid(b)') + '.inner)') + ';', st(c));
    c = 'for (const e of es) { bh.split(e); }\nes.forEach(e => bh.split(e));\nes.forEach(function (e) { bh.split(e); });\nconst f = async e => bh.split(e);';
    ok('循环和 async 函数里等待，普通回调里保持原样', st(c) === 'for (const e of es) { ' + Y('bh.split(e)') + '; }\nes.forEach(e => bh.split(e));\nes.forEach(function (e) { bh.split(e); });\nconst f = async e => ' + Y('bh.split(e)') + ';', st(c));
    c = "bh.print('bh.split(1)', \"bh.mesh()\"); // bh.mesh()\n/* bh.mesh() */ const r = /bh.mesh(\\)[/]/.test(`bh.mesh() \\` ${x}`), q = a / b / bh.meshStats().qmin; x.bh.mesh(); bh.faceAt(p);";
    ok('字符串、注释、正则、模板文字、查询函数不动', st(c) === c, st(c));
    c = 'const t = `${bh.mesh()} 个`;';
    ok('模板里的代码照常处理', st(c) === 'const t = `${' + Y('bh.mesh()') + '} 个`;', st(c));
    c = 'const a = 1\nbh.mesh()\nconst 长度 = a / 2\nif (a)\n  bh.mesh()\nelse\n  bh.split(e)';
    ok('不写分号、中文变量名、不带花括号的 if', st(c) === 'const a = 1\n' + Y('bh.mesh()') + '\nconst 长度 = a / 2\nif (a)\n  ' + Y('bh.mesh()') + '\nelse\n  ' + Y('bh.split(e)'), st(c));
    ok('行数不变', st(c).split('\n').length === c.split('\n').length, st(c).split('\n').length + ' 行');
    ok('扫描不了的文本原样返回', st('bh.mesh(;') === 'bh.mesh(;' && st("bh.mesh(); const s = 'abc") === "bh.mesh(); const s = 'abc" && st('bh.mesh(); }') === 'bh.mesh(); }', 'ok');

    const TL = src => BH.steppable(src, ['mesh', 'split'], ['mesh', 'surfaceDeviation']);
    c = 'bh.split(e);\nconst m = bh.mesh(), d = bh . surfaceDeviation().max;\nfs.forEach(f => bh.mesh());';
    ok('长操作改成分片执行的形式，回调里的保持原样', TL(c) === Y('bh.split(e)') + ';\nconst m = bh._keep(await bh.$mesh(), await bh._yield()), d = bh._keep(await bh . $surfaceDeviation()).max;\nfs.forEach(f => bh.mesh());', TL(c));
    const rows = [];
    let shape = true;
    for (const name in window.BH_SCRIPTS) {
      const src = window.BH_SCRIPTS[name], out = A.api.steppable(src), n = out.split('bh._keep(').length - 1, cmds = (src.match(/\bbh\.\w+\(/g) || []).filter(x => A.api.steppable(x + ')') !== x + ')').length;
      let good = true;
      try { new (Object.getPrototypeOf(async function () {}).constructor)('bh', 'V', out); } catch (e) { good = false; }
      if (!good || !n || out.split('\n').length !== src.split('\n').length || out.split('bh._keep(await bh.$surfaceDeviation())').join('bh.surfaceDeviation()').split('bh._keep(await ').join('').split('bh._keep(').join('').split(', await bh._yield())').join('').split('bh.$').join('bh.') !== src) shape = false;
      rows.push(name.slice(0, 2) + ':' + n + '/' + cmds);
    }
    ok('自带脚本改写后能编译、行数不变、去掉插入的部分就是原文', shape, '可等待的命令调用 / 全部命令调用 ' + rows.join(' '));

    // 2 a script whose commands are all at the top level: one refresh and one progress line per command
    const seen = [];
    let frames = 0, counting = true, blocked = '';
    const ch = new MessageChannel();   // counts turns of the event loop: the page can only paint between them (timers are too coarse)
    ch.port1.onmessage = () => { frames++; if (counting) ch.port2.postMessage(0); };
    ch.port2.postMessage(0);
    (function fr() { frames++; if (counting) requestAnimationFrame(fr); })();   // a frame is a chance to paint as well
    await new Promise(r => setTimeout(r, 20));   // the counter is running before the script starts
    const mo = new MutationObserver(() => {
      const k = /^正在执行第 (\d+) 步/.exec(gid('status').textContent);
      if (!k || (seen.length && seen[seen.length - 1].n === +k[1])) return;
      const d = A.play.active && A.play.diff;
      seen.push({ n: +k[1], frames, blocks: Object.keys(m.st.blocks).length, steps: A.play.steps.length, hl: d ? d.lines.length + d.pts.length + d.quads.length : 0, busy: A.busy && document.body.classList.contains('busy') && gid('taskPanel').inert && gid('ribbon').inert && gid('btnUndo').inert && !document.querySelector('[data-view=fit]').inert && !gid('tabs').inert, mesh: !!m.mesh });
      if (+k[1] === 4) { A.OPS.opMesh(); blocked = lastLog() + ' / 网格 ' + !!m.mesh; }
    });
    mo.observe(gid('status'), { childList: true, characterData: true, subtree: true });
    const name = '01_带孔方块.js';
    let good = await A.runScript(window.BH_SCRIPTS[name]);
    say(seen.map(s => s.n + ':轮' + s.frames + ' 块' + s.blocks + ' 步' + s.steps + ' 高亮' + s.hl + (s.mesh ? ' 网格' : '')).join('\n'));
    ok('每条命令一条进度提示', good && seen.map(s => s.n).join() === '1,2,3,4,5,6,7,8,9' && seen.every((s, i) => s.steps === (i ? i : s.steps)), seen.map(s => s.n).join());
    ok('相邻两步之间脚本让出过主线程', seen.every((s, i) => !i || s.frames > seen[i - 1].frames), seen.map(s => s.frames).join());
    ok('画面跟着命令变：建块 1 块，O 型切分 5 块，删中心块 4 块，最后有网格', seen[3].blocks === 1 && seen[4].blocks === 5 && seen[5].blocks === 4 && !seen[6].mesh && seen[7].mesh, seen.map(s => s.blocks).join());
    ok('建块、O 型切分、关联这几步标出了改动', [3, 4, 6].every(i => seen[i].hl > 0), seen.map(s => s.hl).join());
    ok('运行期间界面锁住，视图按钮可用', seen.every(s => s.busy), seen.map(s => +s.busy).join(''));
    ok('运行期间的界面操作被拦住', blocked.includes('脚本正在运行') && blocked.endsWith('false'), blocked);
    ok('结束后解锁，结果不变', !document.body.classList.contains('busy') && !gid('taskPanel').inert && !gid('ribbon').inert && !gid('btnUndo').inert && m.mesh.ne === 2000 && m.mesh.nn === 2640 && A.play.steps.length === 8 && !A.play.active, lastLog());
    ok('完成信息里有步数和逐步显示的耗时', /共 8 步，其中逐步显示 [\d.]+ s/.test(lastLog()) && gid('status').className === '', lastLog());

    // 3 commands inside an ordinary callback cannot wait: they show up together at the next command that can
    seen.length = 0;
    good = await A.runScript('bh.reset();\nbh.block([0, 0, 0], [1, 1, 1]);\n[1, 2, 3].forEach(k => bh.block([2 * k, 0, 0], [2 * k + 1, 1, 1]));\nbh.setDefaultN(3);\nbh.mesh();');
    ok('回调里的命令在下一条可等待的命令处一起显示', good && seen.map(s => s.n).join() === '1,2,3,7,8' && A.play.steps.length === 7 && Object.keys(m.st.blocks).length === 4 && m.mesh.ne === 108, seen.map(s => s.n).join() + ' / ' + A.play.steps.length + ' 步 / ' + (m.mesh && m.mesh.ne));

    // 4 an error: the line number is that of the script as written, the interface is unlocked again
    good = await A.runScript('bh.reset();\nbh.block([0, 0, 0], [1, 1, 1]);\nbh.deleteBlocks(["B99"]);\nbh.mesh();');
    ok('出错时报原脚本的行号并解锁', !good && lastLog().includes('脚本第 3 行') && !document.body.classList.contains('busy') && !gid('taskPanel').inert && !gid('ribbon').inert && !A.play.active, lastLog());
    A.OPS.opMesh();
    ok('出错后可以继续操作', !!m.mesh && m.mesh.ne > 0, lastLog());
    const n0 = A.play.steps.length;
    good = await A.runScript('bh.reset();\nbh.block([0, 0, 0], [1, 1, 1]);\nbh.mesh(;');
    ok('语法错误照旧报错，一条命令也不执行', !good && !A.busy && A.play.steps.length === n0 && lastLog().includes('脚本出错'), lastLog());

    // 5 long operations run in slices: the page draws in between, the status bar shows what runs and how far it is
    const sum = mesh => { let t = 0; for (let i = 0; i < mesh.X.length; i++) t += mesh.X[i] * ((i % 7) + 1); return mesh.nn + '/' + mesh.ne + '/' + t.toPrecision(12); };
    const code5 = window.BH_SCRIPTS[name] + '\nbh.smooth(2);\nbh.print(JSON.stringify(bh.surfaceDeviation()));\n';
    good = await A.runScript(code5);
    const whole = { ok: good, sum: sum(m.mesh), out: gid('scriptOut').textContent, rec: A.api.recorded.join('\n'), bdf: A.lastDownload.text.length };
    const texts = [];
    let bar = 0;
    const mo2 = new MutationObserver(() => { const t = gid('status').textContent; if (t !== texts[texts.length - 1]) texts.push(t); if (!gid('stProg').hidden) bar++; });
    mo2.observe(gid('statusbar'), { childList: true, characterData: true, subtree: true, attributes: true });
    const L0 = Object.assign({}, BH.LONG);
    Object.assign(BH.LONG, { mesh: 100, smooth: 100, bdf: 100, dev: -1 });
    good = await A.runScript(code5);
    const has = re => texts.some(t => re.test(t));
    say(texts.filter(t => /：|，|导入/.test(t) && t.startsWith('正在执行') || t.startsWith('已完成')).map(t => '  ' + t).join('\n'));
    ok('分片执行的结果与一次执行完全相同', good && whole.ok && sum(m.mesh) === whole.sum && gid('scriptOut').textContent === whole.out && A.api.recorded.join('\n') === whole.rec && A.lastDownload.text.length === whole.bdf && A.play.steps.length === 9, sum(m.mesh) + ' / ' + A.play.steps.length + ' 步');
    ok('状态栏写出正在执行的命令和进度：生成网格', has(/^正在执行第 7 步：生成网格　块 \d+ \/ 4　\d+%$/));
    ok('导出 BDF、光顺', has(/^正在执行第 8 步：导出 BDF　\d+%$/) && has(/^正在执行第 9 步：光顺　轮 \d+ \/ 2　\d+%$/));
    ok('命令之间的长查询：计算网格到几何面的距离', has(/^已完成 7 步，计算网格到几何面的距离　节点 \d+ \/ \d+　\d+%$/));
    ok('读几何文件之前先写明', has(/^正在执行第 2 步：导入几何　bh_hollow_box\.step$/));
    ok('进度条出现过，结束后收起', bar > 0 && gid('stProg').hidden && !A.busy && getComputedStyle(gid('stBusy')).display === 'none', bar + ' 次');
    // the same from the buttons
    texts.length = 0;
    const und = m.undoStack.length, nst = A.play.steps.length, before = m.mesh;
    const pm = A.OPS.opMesh(), shown = gid('status').textContent;
    const lockedNow = !!pm && typeof pm.then === 'function' && A.busy && gid('ribbon').inert && getComputedStyle(gid('stBusy')).display !== 'none';
    const second = A.OPS.opSmooth(), refused = lastLog();
    const done = await pm;
    ok('按钮触发的大网格也分片执行，期间界面锁定', lockedNow && done === true && !A.busy && !gid('ribbon').inert && /^正在生成网格　块 \d+ \/ 4　\d+%$/.test(shown), shown);
    ok('期间的其他操作被拦住', second === false && refused.includes('正在生成网格，等它结束后再操作'), refused);
    ok('完成后记录一步、可撤销', A.play.steps.length === nst + 1 && A.api.recorded[A.api.recorded.length - 1] === 'bh.mesh();' && m.undoStack.length === und + 1 && m.mesh !== before && m.mesh.ne === 2000 && lastLog().startsWith('生成网格：2000 个六面体'), lastLog());
    gid('btnUndo').click();
    ok('撤销回到之前的网格', m.mesh === before, lastLog());
    Object.assign(BH.LONG, L0);
    ok('小网格照旧一次完成', A.OPS.opMesh() === true && !A.busy && m.mesh.ne === 2000, lastLog());
    const d1 = A.api.surfaceDeviation(), t1 = performance.now(), d2 = A.api.surfaceDeviation();
    ok('同一网格的距离只算一次', JSON.stringify(d1) === JSON.stringify(d2) && d1 !== d2 && d1.nodes === 484, JSON.stringify(d2) + ' ' + (performance.now() - t1).toFixed(1) + ' ms');
    // 6 optional dwell: every shown step stays for at least the chosen time
    const lap = async ms => { gid('selStepDwell').value = String(ms); const t = performance.now(); const r = await A.runScript(['bh.reset();', 'bh.block([0, 0, 0], [1, 1, 1]);', 'bh.setDefaultN(3);', 'bh.mesh();'].join(String.fromCharCode(10))); return [r, performance.now() - t, +/逐步显示 ([\d.]+) s/.exec(lastLog())[1]]; };
    const l0 = await lap(0), l1 = await lap(100), l2 = await lap(200);
    gid('selStepDwell').value = '0';
    ok('每步停留 100 / 200 ms：4 步的脚本相应变长，结果不变', l0[0] && l1[0] && l2[0] && l1[2] >= 0.35 && l1[2] < 0.8 && l2[2] >= 0.7 && l2[2] < 1.4 && l0[2] < 0.35 && m.mesh.ne === 27, '逐步显示 ' + [l0, l1, l2].map(l => l[2].toFixed(2)).join(' / ') + ' s，' + [l0, l1, l2].map(l => l[0]).join(' ') + '，六面体 ' + (m.mesh && m.mesh.ne) + '，段数 ' + m.st.defN + '，录制 ' + A.api.recorded.length + ' 行');
    mo2.disconnect();
    mo.disconnect(); counting = false;
  };
  // ribbon, task panel, model manager (desktop-style layout)
  S.layout = async function () {
    const ok = (name, cond, info) => say((cond ? 'PASS ' : 'FAIL ') + name + '  [' + (info === undefined ? '' : info) + ']');
    const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)], vis = el => !!el && el.getClientRects().length > 0;
    const tabs = qa('#tabs button').map(b => b.dataset.tab);
    ok('10 个页签，每个都有功能区和面板', tabs.length === 10 && tabs.every(t => q('[data-ribbon=' + t + ']') && q('[data-panel=' + t + ']')), tabs.join(' '));
    // every operation button can be reached: it is in a task that has a ribbon button, or is a ribbon button itself
    const lost = [], hiddenOps = [];
    for (const id in A.OPS) {
      const el = document.getElementById(id);
      if (!el) { if (!['opImport', 'opOpen', 'opSave'].includes(id) && !qa('#ribbon .rb').length) lost.push(id); continue; }
      const task = el.closest('[data-task]'), tab = el.closest('[data-panel]');
      if (!task || !tab || !q('[data-ribbon=' + tab.dataset.panel + '] [data-task=' + task.dataset.task + ']')) { lost.push(id); continue; }
      q('#tabs [data-tab=' + tab.dataset.panel + ']').click();
      q('[data-ribbon=' + tab.dataset.panel + '] [data-task=' + task.dataset.task + ']').click();
      if (!vis(el) || q('#taskTitle').textContent !== task.dataset.title) hiddenOps.push(id);
    }
    ok('每个操作按钮都能从功能区打开', !lost.length && !hiddenOps.length, Object.keys(A.OPS).length + ' 个操作；找不到 ' + lost.join(',') + '；打不开 ' + hiddenOps.join(','));
    const inputs = qa('#taskPanel input, #taskPanel select, #taskPanel textarea').filter(e => !e.closest('[data-task]') && !e.closest('.always'));
    ok('面板里没有游离在任务之外的输入', !inputs.length, inputs.map(e => e.id).join(','));
    q('#tabs [data-tab=block]').click(); q('[data-ribbon=block] [data-task=create]').click();
    ok('分块页：只显示分块功能区，“创建块”面板只有建块的按钮', vis(q('[data-ribbon=block]')) && !vis(q('[data-ribbon=geom]')) && vis(q('#opBlockOnSolid')) && !vis(q('#opSplit')) && q('#taskTitle').textContent === '创建块', q('#taskTitle').textContent);
    q('[data-ribbon=block] [data-task=split]').click();
    ok('点功能区“切分”：面板换成切分', vis(q('#opSplit')) && !vis(q('#opBlockOnSolid')) && q('[data-ribbon=block] [data-task=split]').classList.contains('on'), q('#taskTitle').textContent);
    q('#tabs [data-tab=mesh]').click(); q('#tabs [data-tab=block]').click();
    ok('换页再回来保持上次的任务', vis(q('#opSplit')), q('#taskTitle').textContent);
    q('#btnTaskClose').click();
    const closed = !vis(q('#taskPanel'));
    q('[data-ribbon=block] [data-task=ogrid]').click();
    ok('关闭面板后点功能区重新打开', closed && vis(q('#opOgrid')), q('#taskTitle').textContent);
    q('#btnTaskMin').click();
    const min = !vis(q('#opOgrid')) && vis(q('#taskTitle'));
    q('#btnTaskShow').click();
    ok('折叠 / 展开面板', min && vis(q('#opOgrid')));

    // ribbon buttons that act directly, and the model manager
    await A.api.importStep('bh_hollow_box.step');
    A.OPS.opBlockOnSolid();
    A.api.split(A.api.edgeAt([0.5, 0, 0]), 0.5);
    A.api.setGroup([A.api.blockAt([0.25, 0.5, 0.5])], 'left'); A.api.setGroup([A.api.faceAt([0, 0.5, 0.5])], 'inlet');
    A.refreshAll();
    q('#tabs [data-tab=mesh]').click();
    qa('[data-ribbon=mesh] .rb')[0].click();
    const t = id => document.getElementById(id).textContent;
    ok('功能区“六面体”直接生成网格', !!m.mesh && m.mesh.ne > 0 && /生成网格/.test(lastLog()), lastLog());
    ok('模型管理器的数量', t('tnSolid') === '1' && t('tnSurf') === String(m.geom.surfaces.length) && t('tnBlock') === '2' && t('tnVert') === '12' && t('tnHex') === String(m.mesh.ne) && t('tnNode') === String(m.mesh.nn) && t('tnGroup') === '2',
      ['tnSolid', 'tnSurf', 'tnCurve', 'tnPoint', 'tnBlock', 'tnFace', 'tnEdge', 'tnVert', 'tnHex', 'tnNode', 'tnGroup'].map(t).join(' '));
    const gl = qa('#groupList div');
    gl.find(d => d.firstChild.textContent === 'inlet').click();
    ok('点分组选中该组的实体', gl.length === 2 && A.sel.length === 1 && A.sel[0].type === 'tf', gl.map(d => d.textContent).join(' | '));
    const ck = q('#tree [data-show=tf]'); ck.click();
    const off = A.show.tf === false; ck.click();
    ok('模型管理器的显示开关', off && A.show.tf === true);
    q('[data-side=info]').click();
    ok('信息页显示所选实体', vis(q('#info')) && !vis(q('#log')) && /块面/.test(q('#info').textContent), q('#info').textContent.replace(/\n/g, ' / '));
    q('[data-side=log]').click();
    ok('状态栏：左边是消息，右边是数量', /网格/.test(q('#stCounts').textContent) && q('#status').textContent.length > 0 && !/几何：体/.test(q('#status').textContent), q('#stCounts').textContent);
    q('#btnHelp').click();
    const helpOn = vis(q('#help .box')); q('#btnHelpClose').click();
    ok('文件页的“操作说明”', helpOn && !vis(q('#help .box')));
    const fb = qa('[data-ribbon=file] .rb').map(b => b.textContent);
    ok('文件页：有新建会话，没有导入几何 / 清空几何', fb.includes('新建会话') && !fb.includes('导入几何') && !fb.includes('清空几何') && !q('#btnImport') && !!q('#opImport') && !!q('#opClearGeom'), fb.join(' '));
    let asked = 0; const cf = window.confirm;
    window.confirm = () => { asked++; return false; };
    qa('[data-ribbon=file] .rb').find(b => b.textContent === '新建会话').click();
    const kept = asked === 1 && m.geom.solids.length === 1 && Object.keys(m.st.blocks).length === 2;
    window.confirm = () => { asked++; return true; };
    qa('[data-ribbon=file] .rb').find(b => b.textContent === '新建会话').click();
    ok('新建会话：先确认，取消则不动，确定后清空几何 / 块 / 网格 / 分组 / 撤销 / 录制 / 回放', kept && asked === 2 && m.geom.solids.length === 0 && m.geom.surfaces.length === 0 && Object.keys(m.st.blocks).length === 0 && Object.keys(m.st.verts).length === 0 && !m.mesh
      && m.undoStack.length === 0 && A.api.recorded.length === 0 && A.play.steps.length === 0 && q('#playbar').hidden && t('tnSolid') === '0' && t('tnBlock') === '0' && t('tnGroup') === '0' && q('#docName').textContent === '',
      [asked, t('tnSolid'), t('tnBlock'), t('tnHex'), t('tnGroup'), A.api.recorded.length, A.play.steps.length, lastLog()].join(' '));
    qa('[data-ribbon=file] .rb').find(b => b.textContent === '新建会话').click();
    ok('空会话上新建不再询问', asked === 2);
    window.confirm = cf;
    const tr = q('#triad').getContext('2d').getImageData(0, 0, q('#triad').width, q('#triad').height).data;
    let painted = 0; for (let i = 3; i < tr.length; i += 4) if (tr[i]) painted++;
    ok('右下角坐标轴已绘制', painted > 500, painted + ' px');
    const r = q('#view').getBoundingClientRect(), d = q('#dock').getBoundingClientRect();
    ok('面板浮在视图左上角，不挤占视图', d.left >= r.left && d.left - r.left < 20 && q('#cv').getBoundingClientRect().width === r.width, Math.round(r.width) + ' × ' + Math.round(r.height));
    // one row only between the window caption and the ribbon; icon and program name are not repeated in the page
    const tb = q('#topbar').getBoundingClientRect(), t0 = q('#tabs button').getBoundingClientRect(), un = q('#btnUndo').getBoundingClientRect(), rb = q('#ribbon').getBoundingClientRect();
    ok('页签和撤销 / 重做同在一行，紧贴窗口顶部', tb.top === 0 && tb.height === 30 && rb.top === 30 && t0.top === 0 && t0.left < 20 && un.top < 30 && un.left > qa('#tabs button').pop().getBoundingClientRect().right, 'topbar ' + tb.height + ' ribbon.top ' + rb.top + ' undo.left ' + Math.round(un.left));
    ok('页面里不再重复图标和程序名', !q('#app .logo') && !q('#app .brand') && !qa('#app img').length && !!q('link[rel=icon]') && document.title === 'BlockHex 分块六面体网格', document.title);
  };
  // how alive the page is while a script runs: the longest pauses between two frames and what the status bar said then
  // (meaningful in a visible window only, e.g. python tests/exe_check.py "auto=alive&name=<script>")
  S.alive = async function () {
    const name = decodeURIComponent(prm.name), st = document.getElementById('status'), gaps = [];
    let last = performance.now(), on = true, frames = 0;
    (function f() { const t = performance.now(); frames++; if (t - last > 250) gaps.push([Math.round(t - last), st.textContent.slice(0, 60)]); last = t; if (on) requestAnimationFrame(f); })();
    const t0 = performance.now(), ok = await A.runScript(window.BH_SCRIPTS[name]);
    on = false;
    const total = performance.now() - t0, frozen = gaps.reduce((a, g) => a + g[0], 0);
    say('ALIVE ' + name + (ok ? ' OK ' : ' FAILED ') + (total / 1000).toFixed(1) + ' s, ' + frames + ' frames, ' + gaps.length + ' pauses over 0.25 s, ' + (frozen / 1000).toFixed(1) + ' s in them, longest ' + (Math.max(0, ...gaps.map(g => g[0])) / 1000).toFixed(1) + ' s');
    say(gaps.sort((a, b) => b[0] - a[0]).slice(0, 12).map(g => '  ' + (g[0] / 1000).toFixed(1) + ' s  ' + g[1]).join('\n'));
    say(lastLog());
  };
  (S[prm.auto] || (async () => say('no scenario')))().catch(e => say('EXCEPTION ' + (e.stack || e))).then(() => { say('END'); A.render(); document.title = 'DONE'; });
})();
