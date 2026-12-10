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
