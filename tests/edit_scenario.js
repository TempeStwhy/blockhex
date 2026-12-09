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
