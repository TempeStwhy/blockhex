#!/usr/bin/env python3
"""Pack BlockHex into one self-contained HTML (three.js + OCC wasm inlined)."""
import base64, os, io
D = os.path.dirname(os.path.abspath(__file__))
rd = lambda p, m='r': open(os.path.join(D, p), m, **({} if 'b' in m else {'encoding': 'utf-8'})).read()
b64 = base64.b64encode(rd('vendor/occt-import-js.wasm', 'rb')).decode()
os.makedirs(os.path.join(D, 'build'), exist_ok=True)
open(os.path.join(D, 'build/wasm_b64.js'), 'w').write('window.OCCT_WASM_B64="%s";\n' % b64)
out = io.StringIO()
out.write('window.BH_TEST_STEP={};\n')
for f in sorted(os.listdir(os.path.join(D, 'models'))):
    out.write('window.BH_TEST_STEP[%r]="%s";\n' % (f, base64.b64encode(rd('models/' + f, 'rb')).decode()))
open(os.path.join(D, 'build/models_b64.js'), 'w').write(out.getvalue())
import json
sc = {f: rd('scripts/' + f) for f in sorted(os.listdir(os.path.join(D, 'scripts'))) if f.endswith('.js')}
open(os.path.join(D, 'build/scripts.js'), 'w', encoding='utf-8').write('window.BH_SCRIPTS=' + json.dumps(sc, ensure_ascii=False) + ';\n')
if os.path.exists(os.path.join(D, 'src/app.js')):
    html = rd('src/index.html')
    def inline(tag, path):
        global html
        body = rd(path).replace('</script', '<\/script')
        assert tag in html, tag
        html = html.replace(tag, '<script>\n' + body + '\n</script>')
    inline('<script src="../vendor/three.min.js"></script>', 'vendor/three.min.js')
    inline('<script src="../vendor/occt-import-js.js"></script>', 'vendor/occt-import-js.js')
    inline('<script src="../build/wasm_b64.js"></script>', 'build/wasm_b64.js')
    inline('<script src="../build/models_b64.js"></script>', 'build/models_b64.js')
    inline('<script src="../build/scripts.js"></script>', 'build/scripts.js')
    for s in ['geom', 'topo', 'mesh', 'script', 'app']:
        inline('<script src="%s.js"></script>' % s, 'src/%s.js' % s)
    html = html.replace('<link rel="stylesheet" href="app.css">', '<style>\n' + rd('src/app.css') + '\n</style>')
    open(os.path.join(D, 'BlockHex.html'), 'w', encoding='utf-8').write(html)
    print('BlockHex.html', len(html))
print('ok')
if os.path.exists(os.path.join(D, 'BlockHex.html')):
    html = rd('BlockHex.html')
    # models_local/ holds geometry that is not published (git-ignored): it goes into the test page only, never into
    # BlockHex.html, so that the scripts written for it can be run and checked on this machine
    local = ''
    L = os.path.join(D, 'models_local')
    for f in sorted(os.listdir(L)) if os.path.isdir(L) else []:
        local += 'window.BH_TEST_STEP[%r]="%s";\n' % (f, base64.b64encode(rd('models_local/' + f, 'rb')).decode())
        print('local model (test page only)', f)
    html = html.replace('</body>', '<script>\n' + local + rd('tests/auto.js') + '\n</script>\n</body>')
    open(os.path.join(D, 'build/app_test.html'), 'w', encoding='utf-8').write(html)
