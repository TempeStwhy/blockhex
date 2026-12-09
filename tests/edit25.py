p='/mnt/d/_mk/blockhex/src/script.js'
s=open(p,encoding='utf-8').read()
a="    def('mergeVertices', (keep, drop, mid) => { model.mergeVertices(vId(keep), vId(drop), !!mid); });"
assert s.count(a)==1
s=s.replace(a,"    // drop may be a list: all of them are fused into keep (needed to collapse a face of a block to a point)\n    def('mergeVertices', (keep, drop, mid) => { model.fuseVertexPairs(list(drop).map(d => [vId(keep), vId(d)]), !!mid); });")
open(p,'w',encoding='utf-8').write(s)
print('ok')
