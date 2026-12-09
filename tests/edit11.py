R = '/mnt/d/_mk/blockhex/'

def patch(path, pairs):
    s = open(R + path, encoding='utf-8').read()
    for old, new in pairs:
        assert s.count(old) == 1, (path, old[:70], s.count(old))
        s = s.replace(old, new)
    open(R + path, 'w', encoding='utf-8').write(s)

patch('src/app.js', [
    ("      else if (e.key === 'Delete') OPS.opDelete();", "      else if (e.key === 'Delete') OPS.opDelete();\n      else if (e.key === 'ArrowLeft' && play.steps.length) $('pbPrev').click();\n      else if (e.key === 'ArrowRight' && play.steps.length) $('pbNext').click();"),
])
patch('src/app.css', [("#playbar { position: absolute; left: 8px; right: 8px; bottom: 46px;", "#playbar { position: absolute; left: 8px; right: 8px; top: 46px;")])
patch('tests/script_scenario.js', [
    ("    if (prm.hide) {", "    if (prm.step != null) A.showStep(+prm.step);\n    if (prm.hide) {"),
    ("  S.uirec = async function () {", """  S.play = async function () {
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
    say(rows.join('\\n'));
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
    await A.runScript('bh.reset();\\n' + A.api.recorded.join('\\n'));
    ok('截断后的录制可重放', !!m.mesh && sum(m.mesh) === sA, sum(m.mesh) + ' vs ' + sA);
  };
  S.uirec = async function () {"""),
])
p = R + 'tests/merge_ops.py'
s = open(p, encoding='utf-8').read()
open(p, 'w', encoding='utf-8').write(s)
print('ok')
