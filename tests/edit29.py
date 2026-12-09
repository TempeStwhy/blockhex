p='/mnt/d/_mk/blockhex/tests/edit_scenario.js'
s=open(p,encoding='utf-8').read()
a=s.index("    ok('绕过指定点的自定义轴旋转'"); b=s.index("    api.reset(); box([0, 0, 0], [2, 1, 1]);")
s=s[:a]+"    ok('绕过指定点的自定义轴旋转', !!vAt([1, -1, 0]) && !vAt([0, 0, 0]), Object.values(m.st.verts).map(v => v.p.map(x => +x.toFixed(3)).join(',')).join(' | '));\n"+s[b:]
open(p,'w',encoding='utf-8').write(s)
p='/mnt/d/_mk/blockhex/tests/merge_ops.py'
s=open(p,encoding='utf-8').read()
s=s.replace("for name in ['ops', 'nav', 'script', 'play', 'uirec']:","for name in ['ops', 'nav', 'script', 'play', 'uirec', 'edit']:")
s=s.replace("for f in ['ops_scenario.js', 'nav_scenario.js', 'script_scenario.js'])","for f in ['ops_scenario.js', 'nav_scenario.js', 'script_scenario.js', 'edit_scenario.js'])")
s=s.replace("['hollow', 'tee', 'ops', 'nav', 'script', 'play', 'uirec'] if","['hollow', 'tee', 'ops', 'nav', 'script', 'play', 'uirec', 'edit'] if")
open(p,'w',encoding='utf-8').write(s)
