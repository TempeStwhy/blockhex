p='/mnt/d/_mk/blockhex/tests/test_edit.html'
s=open(p,encoding='utf-8').read()
a=s.index("    fresh(); bh.block([0, 0, 0], [1, 1, 1]);\n    bh.mergeVertices('N1', 'N2'.length"); b=s.index("  await sec('E3 selective split'")
s=s[:a]+"  });\n\n"+s[b:]
s=s.replace("nb() === 3 && nv() === 24 && model.derive().vBlocks.get(2) === undefined || true, nv()","nb() === 3 && nv() === 24, nv()")
open(p,'w',encoding='utf-8').write(s)
