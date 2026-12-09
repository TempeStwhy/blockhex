R = '/mnt/d/_mk/blockhex/'
p = R + 'tests/auto.js'
s = open(p, encoding='utf-8').read()
old = "    await A.importBytes('bh_hollow_box.step', Uint8Array.from(atob(window.BH_TEST_STEP['bh_hollow_box.step']), c => c.charCodeAt(0)));\n    if (step(1, '导入')) return;"
assert s.count(old) == 1
s = s.replace(old, "    await A.api.importStep('bh_hollow_box.step');   // same path as the example drop-down\n    if (step(1, '导入')) return;")
tag = '  S.uirec = async function'
while s.count(tag) > 1:
    a = s.rindex(tag)
    b = s.index('  (S[prm.auto]', a)
    s = s[:a] + s[b:]
open(p, 'w', encoding='utf-8').write(s)
print('uirec defs', s.count(tag))
