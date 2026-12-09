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
    }
    if (m.mesh && prm.replay) {
      // replay what the recorder captured and compare the meshes
      const s1 = sum(m.mesh), recd = A.api.recorded.join('\n');
      await A.runScript(recd);
      say('REPLAY of ' + recd.split('\n').length + ' recorded lines: ' + (m.mesh && sum(m.mesh) === s1 ? 'IDENTICAL mesh' : 'DIFFERENT') + '  ' + s1 + ' vs ' + (m.mesh ? sum(m.mesh) : 'no mesh'));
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
