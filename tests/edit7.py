R = '/mnt/d/_mk/blockhex/'
p = R + 'src/script.js'
s = open(p, encoding='utf-8').read()
old = "    bh.blockAt = p =>"
new = """    bh.edgeBetween = (a, b) => { const k = ekey(vId(a), vId(b)); if (!model.derive().edges.has(k)) throw new Error('这两个顶点之间没有边：' + a + ' ' + b); return eName(k); };
    bh.blockAt = p =>"""
if 'bh.edgeBetween' not in s:
    assert old in s
    s = s.replace(old, new, 1)
    old = "    '  bh.vertices(f) bh.edges(f)"
    assert old in s
    s = s.replace(old, "    '  bh.edgeBetween(N1,N2)   两个顶点之间的边',\n" + old, 1)
    open(p, 'w', encoding='utf-8').write(s)
p = R + 'src/mesh.js'
s = open(p, encoding='utf-8').read()
s = s.replace("'$ BlockHex 结构化六面体网格'", "'$ BlockHex structured hexahedral mesh'")
open(p, 'w', encoding='utf-8').write(s)
p = R + 'tests/merge_ops.py'
s = open(p, encoding='utf-8').read()
s = s.replace("('nav', 'nav_scenario.js')]:", "('nav', 'nav_scenario.js'), ('script', 'script_scenario.js')]:")
open(p, 'w', encoding='utf-8').write(s)
print('ok')
