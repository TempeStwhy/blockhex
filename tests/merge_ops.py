p = '/mnt/d/_mk/blockhex/tests/auto.js'
s = open(p, encoding='utf-8').read()
END = '  (S[prm.auto]'
# drop every scenario that lives in a separate file, then append the current versions
for name in ['ops', 'nav', 'script', 'play', 'uirec', 'edit']:
    tag = '  S.%s = async function' % name
    while tag in s:
        a = s.index(tag)
        rest = s[a + 10:]
        nxt = min(rest.index(t) for t in ['\n  S.', '\n' + END] if t in rest) + a + 10 + 1
        s = s[:a] + s[nxt:]
b = s.index(END)
new = ''.join(open('/mnt/d/_mk/blockhex/tests/' + f, encoding='utf-8').read() for f in ['ops_scenario.js', 'nav_scenario.js', 'script_scenario.js', 'edit_scenario.js', 'layout_scenario.js'])
s = s[:b] + new + s[b:]
open(p, 'w', encoding='utf-8').write(s)
print('merged', [n for n in ['hollow', 'tee', 'ops', 'nav', 'script', 'play', 'uirec', 'edit'] if s.count('  S.%s = async function' % n) == 1])
