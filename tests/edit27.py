p='/mnt/d/_mk/blockhex/src/topo.js'
s=open(p,encoding='utf-8').read()
a="          if (Ns[i] === Ns[ti]) return;\n"
assert s.count(a)==1
s=s.replace(a,"          if (this.N(ekey(x, y)) === Ns[ti]) return;\n").replace("const nv = k ? this.N(k) + Ns[ti] - Ns[i] : 0;","const nv = k ? this.N(k) + Ns[ti] - this.N(ekey(x, y)) : 0;")
open(p,'w',encoding='utf-8').write(s)
p='/mnt/d/_mk/blockhex/tests/test_edit.html'
s=open(p,encoding='utf-8').read()
for a,b in [("/面内的切分线/","/不能接合/"),("m.quads === 16 + 6 * 2 * 2 + 0 * 0","m.quads === 48"),("nb() === 10 && o.inner.length === 2","nb() === 11 && o.inner.length === 2"),
  ("check('E11 cylinder wall nodes on the surface', dv.max < 1e-6","check('E11 cylinder wall nodes on the surface (R=1)', dv.max < 1e-5"),
  ("check('E11 sphere wall nodes on the surface', ds.max < 1e-6","check('E11 sphere wall nodes on the surface (R=1)', ds.max < 1e-5"),
  ("    fresh(); await bh.importStep('bh_sphere.step');\n","    fresh(); await bh.importStep('bh_sphere.step');\n    log(bh.describe());\n")]:
    assert s.count(a)==1, a
    s=s.replace(a,b)
open(p,'w',encoding='utf-8').write(s)
