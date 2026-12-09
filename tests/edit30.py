p='/mnt/d/_mk/blockhex/tests/edit_scenario.js'
s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert s.count(a)==1, (a, s.count(a))
    s=s.replace(a,b)
rep("    A.OPS.opMesh();\n    ok('复合面两侧网格共形 128 / 225'", "    A.clearSel(); A.OPS.opMesh();\n    ok('复合面两侧网格共形 128 / 225'")
rep("setv('inUnref', 2); A.OPS.opUnrefine(); A.OPS.opMesh();", "setv('inUnref', 2); A.OPS.opUnrefine(); A.clearSel(); A.OPS.opMesh();")
rep("!!vAt([1, -1, 0]) && !vAt([0, 0, 0]),", "!!vAt([1, -1, 0]) && !!vAt([0, -1, 0]) && !vAt([1, 1, 0]),")
rep("    ok('BDF 含 CPENTA', A.lastDownload && (A.lastDownload.text.match(/^CPENTA/gm) || []).length === 16);", "    ok('BDF 含 CPENTA', A.lastDownload && (A.lastDownload.text.match(/^CPENTA/gm) || []).length === 16 && lastLog().includes('16 CPENTA'));")
open(p,'w',encoding='utf-8').write(s)
p='/mnt/d/_mk/blockhex/src/script.js'
s=open(p,encoding='utf-8').read()
rep("      return { grid: model.mesh.nn, chexa: model.mesh.ne, bytes: text.length };",
    "      const count = re => (text.match(re) || []).length;\n      return { grid: model.mesh.nn, chexa: count(/^CHEXA/gm), cpenta: count(/^CPENTA/gm), cpyram: count(/^CPYRAM/gm), cquad4: count(/^CQUAD4/gm), bytes: text.length };")
open(p,'w',encoding='utf-8').write(s)
p='/mnt/d/_mk/blockhex/src/app.js'
s=open(p,encoding='utf-8').read()
rep("return r.grid + ' GRID / ' + r.chexa + ' CHEXA'; }),", "return r.grid + ' GRID / ' + r.chexa + ' CHEXA' + (r.cpenta ? ' / ' + r.cpenta + ' CPENTA' : '') + (r.cpyram ? ' / ' + r.cpyram + ' CPYRAM' : '') + (r.cquad4 ? ' / ' + r.cquad4 + ' CQUAD4' : ''); }),")
open(p,'w',encoding='utf-8').write(s)
p='/mnt/d/_mk/blockhex/src/index.html'
s=open(p,encoding='utf-8').read()
rep('<p class="hint">GRID* 大字段 + CHEXA；每个分组一个 PSOLID。</p>', '<p class="hint">GRID* 大字段 + CHEXA；每个分组一个 PSOLID。退化块的单元导出为 CPENTA / CPYRAM，二维面导出为 CQUAD4 + PSHELL，其余分组导出为 SET1。</p>')
open(p,'w',encoding='utf-8').write(s)
print('ok')
