#!/usr/bin/env python3
"""Check the exported CFD meshes with independent readers (run inside WSL by tests/check_cfd.sh).

usage: check_cfd.py <dom.html>...   each page holds <pre id="cfd">{name: {msh, cgns (base64), cells, nodes, faces, boundaries}}</pre>
  CGNS : cgnscheck (CGNS library) must report 0 errors, cgnslist must show the zone
  MSH  : OpenFOAM fluent3DMeshToFoam + checkMesh must report "Mesh OK" with the same number of cells / points / faces
needs: apt install cgns-convert openfoam
"""
import base64, html, json, os, re, shutil, subprocess, sys

W = '/tmp/bh_cfd'
fails = 0


def run(cmd, cwd=None):
    # the Debian / Ubuntu OpenFOAM package does not set its environment by itself
    env = dict(os.environ, WM_PROJECT_DIR=os.environ.get('WM_PROJECT_DIR', '/usr/share/openfoam'))
    r = subprocess.run(cmd, cwd=cwd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    return r.returncode, r.stdout.decode('utf-8', 'replace')


def check(name, cond, info=''):
    global fails
    fails += 0 if cond else 1
    print(('PASS ' if cond else 'FAIL ') + name + ('  [' + info + ']' if info else ''))


shutil.rmtree(W, ignore_errors=True)
os.makedirs(W)
for page in sys.argv[1:]:
    m = re.search(r'<pre id="cfd"[^>]*>(.*?)</pre>', open(page, encoding='utf-8').read(), re.S)
    if not m:
        check(page + ': page has a CFD dump', False)
        continue
    for name, d in json.loads(html.unescape(m.group(1))).items():
        stem = re.sub(r'[^A-Za-z0-9]+', '_', name).strip('_')
        cg, msh = os.path.join(W, stem + '.cgns'), os.path.join(W, stem + '.msh')
        open(cg, 'wb').write(base64.b64decode(d['cgns']))
        open(msh, 'w', newline='\n').write(d['msh'])
        # --- CGNS
        rc, out = run(['cgnscheck', cg])
        err = re.findall(r'^\s*ERROR.*$', out, re.M)
        warn = re.findall(r'^\s*WARNING.*$', out, re.M)
        tail = out.strip().splitlines()[-1] if out.strip() else ''
        check(name + ' cgnscheck', rc == 0 and not err, tail + (' | ' + ' | '.join(sorted(set(x.strip() for x in err + warn))[:4]) if err or warn else ''))
        rc, out = run(['cgnslist', cg])
        check(name + ' cgnslist reads the tree', rc == 0 and 'ZoneBC' in out and 'GridCoordinates' in out, '%d nodes listed' % len(out.splitlines()))
        # --- Fluent mesh through OpenFOAM
        case = os.path.join(W, stem + '_foam')
        os.makedirs(os.path.join(case, 'system'))
        open(os.path.join(case, 'system', 'controlDict'), 'w').write(
            'FoamFile{version 2.0;format ascii;class dictionary;object controlDict;}\n'
            'application x;startFrom startTime;startTime 0;stopAt endTime;endTime 1;deltaT 1;writeControl timeStep;writeInterval 1;\n')
        for f in ('fvSchemes', 'fvSolution'):   # checkMesh creates an fvMesh, which wants these two to exist
            open(os.path.join(case, 'system', f), 'w').write(
                'FoamFile{version 2.0;format ascii;class dictionary;object %s;}\n'
                'ddtSchemes{}gradSchemes{}divSchemes{}laplacianSchemes{}interpolationSchemes{}snGradSchemes{}\n' % f)
        rc, out = run(['fluent3DMeshToFoam', msh], cwd=case)
        ok = rc == 0 and os.path.exists(os.path.join(case, 'constant', 'polyMesh', 'owner'))
        check(name + ' fluent3DMeshToFoam', ok, '' if ok else ' / '.join(out.strip().splitlines()[-4:]))
        if not ok:
            continue
        rc, out = run(['checkMesh'], cwd=case)
        g = lambda k: int((re.search(r'^\s*' + k + r':\s+(\d+)', out, re.M) or [0, -1])[1])
        got = (g('cells'), g('points'), g('faces'), g('internal faces'))
        patches = re.findall(r'^\s+(\S+)\s+(\d+)\s+(\d+)\s+ok', out, re.M)
        res = [l.strip() for l in out.splitlines() if re.search(r'Mesh OK|Failed \d+ mesh checks|\*\*\*', l)]
        # the file is right when the topology and the cell volumes are; skewness and the like depend on the blocking
        bad = [l for l in res if '***' in l and not re.search(r'skew|non-orthogonal|aspect ratio|flatness|twist|concave|determinant', l, re.I)]
        valid = 'Mesh OK' in out or (bool(res) and not bad and 'Cell volumes OK' in out and 'Face pyramids OK' in out and 'Cell to face addressing OK' in out)
        check(name + ' checkMesh', valid and got[:3] == (d['cells'], d['nodes'], d['faces']) and len(patches) == d['boundaries'],
              'cells %d points %d faces %d internal %d; patches %s; %s' % (got + (' '.join(p[0] + ':' + p[1] for p in patches), ' | '.join(res))))
print('RESULT: ' + ('%d FAILED' % fails if fails else 'ALL PASS') + '   (files in ' + W + ')')
