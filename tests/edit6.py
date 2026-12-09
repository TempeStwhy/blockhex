p='/mnt/d/_mk/blockhex/src/topo.js'
s=open(p,encoding='utf-8').read()
old="""        for (const id of (vids && vids.length ? vids : Object.keys(this.st.verts))) this.st.verts[id].p = fn(this.st.verts[id].p);
        for (const id in this.st.blocks) this.st.blocks[id].v = this._orient(this.st.blocks[id].v);
"""
new="""        // the geometry does not move with the topology, so the moved entities lose their association
        const st = this.st, moved = new Set((vids && vids.length ? vids : Object.keys(st.verts)).map(Number));
        for (const id of moved) { st.verts[id].p = fn(st.verts[id].p); st.verts[id].a = null; }
        for (const mp of [st.eA, st.fA]) for (const k of Object.keys(mp)) if (parseKey(k).some(v => moved.has(v))) delete mp[k];
        for (const id in st.blocks) st.blocks[id].v = this._orient(st.blocks[id].v);
"""
assert old in s; s=s.replace(old,new)
old="    // ---------- session ----------\n"
new="""    clearGeometry() {
      this.geom = BH.emptyGeometry(); this.sources = [];
      for (const id in this.st.verts) this.st.verts[id].a = null;
      this.st.eA = {}; this.st.fA = {};
      this.undoStack = []; this.redoStack = []; this.mesh = null;
    }

    // ---------- session ----------
"""
assert old in s; s=s.replace(old,new)
open(p,'w',encoding='utf-8').write(s)
p='/mnt/d/_mk/blockhex/src/app.js'
s=open(p,encoding='utf-8').read()
old="opClearGeom: () => { model.geom = BH.emptyGeometry(); model.sources = []; sel.length = 0; rebuildGeom(); refreshAll(); log('已清空几何（已有关联会失效，请重新关联）'); }"
new="opClearGeom: () => { model.clearGeometry(); sel.length = 0; rebuildGeom(); refreshAll(); log('已清空几何，原有的几何关联和撤销记录一并清除'); }"
assert old in s; s=s.replace(old,new)
old="""      model.geom = BH.emptyGeometry(); model.sources = [];
      for (const s of j.sources || [])"""
new="""      model.clearGeometry();
      for (const s of j.sources || [])"""
assert old in s; s=s.replace(old,new)
for name in ['平移','旋转','缩放','镜像']:
    pass
open(p,'w',encoding='utf-8').write(s)
print('ok')
