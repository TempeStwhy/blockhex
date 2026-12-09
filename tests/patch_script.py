R = '/mnt/d/_mk/blockhex/'
p = R + 'src/app.js'
s = open(p, encoding='utf-8').read()

def rep(old, new, cnt=1):
    global s
    assert s.count(old) == cnt, (old, s.count(old))
    s = s.replace(old, new)

a = s.index('  function geomTarget() {')
b = s.index('  // ------------------------------------------------------------------ events')
s = s[:a] + open(R + 'tests/app_mid.js.txt', encoding='utf-8').read() + '\n' + s[b:]

rep("""    $('btnUndo').onclick = () => { if (model.undo()) { refreshAll(); log('撤销'); } };
    $('btnRedo').onclick = () => { if (model.redo()) { refreshAll(); log('重做'); } };""",
"""    $('btnUndo').onclick = () => { if (model.undoStack.length) { api.undo(); refreshAll(); log('撤销'); } };
    $('btnRedo').onclick = () => { if (model.redoStack.length) { api.redo(); refreshAll(); log('重做'); } };""")
rep("ex.onchange = async () => { const n = ex.value; ex.value = ''; if (n) { try { await importBytes(n, b64ToBytes(window.BH_TEST_STEP[n])); } catch (e) { log(e.message, true); } } };",
    "ex.onchange = async () => { const n = ex.value; ex.value = ''; if (n) { try { await api.importStep(n); } catch (e) { log(e.message, true); } } };")
rep("run('拖动顶点 N' + d.vid, () => { model.moveVertex(d.vid, p, false); });",
    "run('拖动顶点 N' + d.vid, () => { api.moveVertex('N' + d.vid, p, false); });")
rep("""    const vw = $('view');
    vw.addEventListener('dragover'""",
"""    const ss = $('selScript');
    Object.keys(window.BH_SCRIPTS || {}).forEach(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; ss.appendChild(o); });
    ss.onchange = () => { if (ss.value) $('scriptText').value = window.BH_SCRIPTS[ss.value]; };
    $('btnScriptRun').onclick = () => runScript($('scriptText').value);
    $('btnScriptOpen').onclick = () => $('fileScript').click();
    $('fileScript').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) { $('scriptText').value = await f.text(); ss.value = ''; } };
    $('btnScriptSave').onclick = () => download(ss.value || 'blockhex_script.js', $('scriptText').value);
    $('btnScriptApi').onclick = () => { $('scriptOut').textContent = BH.SCRIPT_HELP; };
    $('btnRecCopy').onclick = () => { $('scriptText').value = 'bh.reset();\\n' + api.recorded.join('\\n') + '\\n'; ss.value = ''; };
    $('btnRecSave').onclick = () => download('blockhex_recorded.js', 'bh.reset();\\n' + api.recorded.join('\\n') + '\\n');
    $('btnRecClear').onclick = () => api.clearRecorded();
    $('scriptText').addEventListener('keydown', e => { if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); $('btnScriptRun').click(); } });

    const vw = $('view');
    vw.addEventListener('dragover'""")
rep("model, sel, show, filt, hidden, view, cam, OPS, importBytes,", "model, sel, show, filt, hidden, view, cam, OPS, api, runScript, importBytes,")
assert 'selVertsOrBlocks' not in s
open(p, 'w', encoding='utf-8').write(s)

p = R + 'src/index.html'
s = open(p, encoding='utf-8').read()
rep('        <button data-tab="export">导出</button>\n', '        <button data-tab="export">导出</button>\n        <button data-tab="script">脚本</button>\n')
rep('    </aside>\n\n    <div id="view">', """
      <section data-panel="script" hidden>
        <h4>脚本</h4>
        <div class="row"><label>示例 <select id="selScript"><option value="">选择…</option></select></label><button id="btnScriptOpen">打开…</button><button id="btnScriptSave">保存</button></div>
        <textarea id="scriptText" spellcheck="false" placeholder="JavaScript 脚本，例如：&#10;bh.reset();&#10;await bh.importStep('bh_hollow_box.step');&#10;const b = bh.blockOnSolid('V0');"></textarea>
        <div class="row"><button id="btnScriptRun" class="primary" title="Ctrl+Enter">运行脚本</button><button id="btnScriptApi">接口列表</button></div>
        <pre id="scriptOut"></pre>
        <h4>操作录制</h4>
        <p class="hint">界面上的每一步操作都记成一行脚本，可以直接回放。导入的文件按文件名引用：示例模型和本次打开页面后导入过的文件可用。</p>
        <textarea id="scriptRec" readonly spellcheck="false"></textarea>
        <div class="row"><button id="btnRecCopy">复制到编辑器</button><button id="btnRecSave">保存</button><button id="btnRecClear">清空</button></div>
      </section>
    </aside>

    <div id="view">""")
rep('    <input type="file" id="fileSession" accept=".json" hidden>\n', '    <input type="file" id="fileSession" accept=".json" hidden>\n    <input type="file" id="fileScript" accept=".js,.txt" hidden>\n')
rep('<script src="../build/models_b64.js"></script>\n', '<script src="../build/models_b64.js"></script>\n<script src="../build/scripts.js"></script>\n')
rep('<script src="mesh.js"></script>\n', '<script src="mesh.js"></script>\n<script src="script.js"></script>\n')
rep('<p><b>快捷键</b>', '<p><b>脚本</b>：“脚本”页可以写 JavaScript 脚本驱动全部操作（接口见“接口列表”），界面操作会自动录制成脚本。</p>\n    <p><b>快捷键</b>')
open(p, 'w', encoding='utf-8').write(s)

p = R + 'src/app.css'
s = open(p, encoding='utf-8').read()
s += """#scriptText, #scriptRec { width: 100%; height: 260px; font: 12px/1.45 Consolas, "Microsoft YaHei", monospace; border: 1px solid #b8c2cc; border-radius: 3px; padding: 4px 6px; resize: vertical; white-space: pre; tab-size: 2; }
#scriptRec { height: 130px; background: #f1f3f5; }
#scriptOut { max-height: 240px; overflow: auto; min-height: 22px; white-space: pre; }
"""
open(p, 'w', encoding='utf-8').write(s)

p = R + 'build.py'
s = open(p, encoding='utf-8').read()
rep("if os.path.exists(os.path.join(D, 'src/app.js')):\n", """import json
sc = {f: rd('scripts/' + f) for f in sorted(os.listdir(os.path.join(D, 'scripts'))) if f.endswith('.js')}
open(os.path.join(D, 'build/scripts.js'), 'w', encoding='utf-8').write('window.BH_SCRIPTS=' + json.dumps(sc, ensure_ascii=False) + ';\\n')
if os.path.exists(os.path.join(D, 'src/app.js')):
""")
rep("    for s in ['geom', 'topo', 'mesh', 'app']:", "    inline('<script src=\"../build/scripts.js\"></script>', 'build/scripts.js')\n    for s in ['geom', 'topo', 'mesh', 'script', 'app']:")
open(p, 'w', encoding='utf-8').write(s)
print('patched')
