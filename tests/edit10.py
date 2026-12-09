R = '/mnt/d/_mk/blockhex/'

def patch(path, pairs):
    s = open(R + path, encoding='utf-8').read()
    for old, new in pairs:
        assert s.count(old) == 1, (path, old[:70], s.count(old))
        s = s.replace(old, new)
    open(R + path, 'w', encoding='utf-8').write(s)

play = open(R + 'tests/app_play.js.txt', encoding='utf-8').read()

patch('src/script.js', [
    ("""            push((isAsync ? 'await ' : '') + 'bh.' + name + '(' + a.map(fmtArg).join(', ') + ');');
""", """            const line = (isAsync ? 'await ' : '') + 'bh.' + name + '(' + a.map(fmtArg).join(', ') + ');';
            if (name === 'reset') rec.length = 0;
            push(line);
            if (host.step) host.step(line, name);
"""),
    ("    bh.clearRecorded = () =>", "    bh.setRecorded = lines => { rec.length = 0; lines.forEach(l => rec.push(l)); if (host.changed) host.changed(); };\n    bh.clearRecorded = () =>"),
    ("    def('smooth', iters => statsOf(BH.smoothMesh(model, Math.max(1, iters | 0))));",
     """    def('smooth', iters => {
      // smooth a copy so that the snapshot of the previous step keeps its own node positions
      if (model.mesh) model.mesh = Object.assign({}, model.mesh, { X: model.mesh.X.slice() });
      return statsOf(BH.smoothMesh(model, Math.max(1, iters | 0)));
    });"""),
])

patch('src/app.js', [
    ("  // ------------------------------------------------------------------ operations\n", play + "  // ------------------------------------------------------------------ operations\n"),
    ("""  function run(name, fn) {
    try {""", """  function run(name, fn) {
    if (playbackGuard()) return false;
    try {"""),
    ("    changed() { const t = $('scriptRec');", "    step(line, name) { pushStep(line, name); },\n    changed() { const t = $('scriptRec');"),
    ("    if (tris.length) Gr.hl.add(new THREE.Mesh(bufGeo(tris), M.hlFace));",
     """    if (play.active && play.diff) {
      for (const pl of play.diff.lines) Gr.hl.add(new THREE.Line(bufGeo(pl), M.hlLine));
      for (const p of play.diff.pts) pts.push(p);
      for (const q of play.diff.quads) quad(q);
    }
    if (tris.length) Gr.hl.add(new THREE.Mesh(bufGeo(tris), M.hlFace));"""),
    ("    for (const k in show) if (Gr[k]) Gr[k].visible = show[k];\n",
     "    for (const k in show) if (Gr[k]) Gr[k].visible = show[k];\n    if (play.idx >= 0 && play.steps[play.idx] && play.steps[play.idx].nsol === 0) for (const k of ['gs', 'gc', 'gp']) Gr[k].visible = false;\n"),
    ("    opClearGeom: () => { api.clearGeometry();", "    opClearGeom: () => { if (playbackGuard()) return; api.clearGeometry();"),
    ("""    if (scriptBusy) return false;
    scriptBusy = true;""", """    if (scriptBusy) return false;
    scriptBusy = true;
    stopPlay();
    if (viewingPast()) showStep(play.steps.length - 1);
    play.active = false; play.diff = null;"""),
    ("      api.note('此处打开了会话文件，之前的录制不能用来重现当前状态');", "      api.note('此处打开了会话文件，之前的录制不能用来重现当前状态');\n      play.steps.length = 0; pushStep('// 打开会话', 'session');"),
    ("""      if (j.format !== 'blockhex-1') throw new Error('不是 BlockHex 会话文件');
""", """      if (j.format !== 'blockhex-1') throw new Error('不是 BlockHex 会话文件');
      stopPlay();
"""),
    ("    $('btnUndo').onclick = () => { if (model.undoStack.length) {", "    $('btnUndo').onclick = () => { if (!playbackGuard() && model.undoStack.length) {"),
    ("    $('btnRedo').onclick = () => { if (model.redoStack.length) {", "    $('btnRedo').onclick = () => { if (!playbackGuard() && model.redoStack.length) {"),
    ("    const ss = $('selScript');\n", """    $('pbFirst').onclick = () => { stopPlay(); showStep(0); };
    $('pbPrev').onclick = () => { stopPlay(); showStep(play.idx - 1); };
    $('pbNext').onclick = () => { stopPlay(); showStep(play.idx + 1); };
    $('pbLast').onclick = () => { stopPlay(); showStep(play.steps.length - 1); };
    $('pbPlay').onclick = togglePlay;
    $('pbCont').onclick = continueFromStep;
    $('pbSlider').oninput = e => { stopPlay(); showStep(+e.target.value); };
    $('pbList').onchange = e => { stopPlay(); showStep(+e.target.value); };
    $('pbSpeed').onchange = () => { if (play.timer) { stopPlay(); togglePlay(); } };
    const ss = $('selScript');
"""),
    ("OPS, api, runScript, importBytes,", "OPS, api, runScript, play, showStep, togglePlay, continueFromStep, importBytes,"),
])

patch('src/index.html', [
    ('      <div id="status"></div>\n', """      <div id="playbar" hidden>
        <div class="pbrow">
          <b>步骤回放</b>
          <button id="pbFirst">首步</button><button id="pbPrev" title="←">上一步</button><button id="pbPlay">播放</button><button id="pbNext" title="→">下一步</button><button id="pbLast">末步</button>
          <input type="range" id="pbSlider" min="0" max="0" step="1" value="0">
          <select id="pbList"></select>
          <select id="pbSpeed" title="播放速度"><option value="2000">慢</option><option value="1100" selected>中</option><option value="500">快</option></select>
          <button id="pbCont" title="丢弃后面的步骤，从当前这一步继续操作">从此步继续</button>
        </div>
        <div class="pbrow"><span id="pbInfo"></span><code id="pbLine"></code></div>
      </div>
      <div id="status"></div>
"""),
    ('<p><b>快捷键</b>', '<p><b>步骤回放</b>：每执行一步操作或一条脚本命令都会存一份快照。视图下方的回放条可以逐步查看块结构是怎么一步步切出来的，橙色标出这一步新增或改动的边、顶点和面。</p>\n    <p><b>快捷键</b>'),
])

s = open(R + 'src/app.css', encoding='utf-8').read()
s += """#playbar { position: absolute; left: 8px; right: 8px; bottom: 46px; padding: 5px 8px; background: rgba(255,255,255,.94); border: 1px solid #cfd6de; border-radius: 4px; }
#playbar.past { border-color: #f76707; background: rgba(255,244,230,.96); }
#playbar .pbrow { display: flex; align-items: center; gap: 6px; min-width: 0; }
#playbar .pbrow + .pbrow { margin-top: 4px; }
#playbar button, #playbar select { border: 1px solid #aab4c0; background: #fff; border-radius: 3px; padding: 2px 8px; cursor: pointer; font: inherit; }
#playbar button:disabled { color: #adb5bd; cursor: default; }
#pbSlider { flex: 1; min-width: 80px; }
#pbList { max-width: 190px; }
#pbInfo { white-space: nowrap; font-weight: 600; }
#pbLine { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #52606d; font: 12px Consolas, monospace; }
"""
open(R + 'src/app.css', 'w', encoding='utf-8').write(s)
print('ok')
