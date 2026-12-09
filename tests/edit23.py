p='/mnt/d/_mk/blockhex/src/topo.js'
s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert s.count(a)==1, (a, s.count(a))
    s=s.replace(a,b)
rep("    // ---------- discretisation ----------\n", open('/mnt/d/_mk/blockhex/tests/topo_more.js.txt',encoding='utf-8').read()+"    // ---------- discretisation ----------\n")
rep("        for (const k of keys) for (const kk of D.classes.get(D.edges.get(k).cls)) this.st.eN[kk] = n;\n      });",
    "        const fixed = [];\n        for (const k of keys) for (const kk of D.classes.get(D.edges.get(k).cls)) { this.st.eN[kk] = n; fixed.push(kk); }\n        this._balance(fixed);\n      });")
rep("          for (const k of ks) this.st.eN[k] = n;\n        }\n      });", "          for (const k of ks) this.st.eN[k] = n;\n        }\n        this._balance();\n      });")
rep("      for (const [, keys] of D.classes) {\n        let n = null;",
    "      // with composite edges the counts are tied by sums: make them all explicit so that the default cannot break them\n      if (Object.keys(st.chain || {}).length) for (const k of D.edges.keys()) if (st.eN[k] == null) st.eN[k] = st.defN;\n      for (const [, keys] of D.classes) {\n        let n = null;")
rep("    ogrid(bids, excl, k, nl) {\n      const D = this.derive(), st = this.st;\n      const B = new Set(bids.map(Number));",
"""    // propagate: a block behind an excluded face is cut too, the O-grid line goes on through it up to its opposite face
    // (Magix3D splitBlocksWithOgrid, propagate_neighbor_block)
    ogrid(bids, excl, k, nl, propagate) {
      const D = this.derive(), st = this.st;
      const B = new Set(bids.map(Number));
      excl = (excl || []).slice();
      for (let i = 0; propagate && i < excl.length; i++) {
        const f = D.faces.get(excl[i]), out = f && f.blocks.find(b => !B.has(b));
        if (out == null || !f.blocks.some(b => B.has(b))) continue;
        const bv = st.blocks[out].v, q = FACES.findIndex(l => fkey4(l.map(j => bv[j])) === excl[i]);
        if (q < 0) continue;
        B.add(out);
        excl.push(fkey4(FACES[q ^ 1].map(j => bv[j])));
        excl.splice(i--, 1);
      }
      for (const b of B) if (this.isComposite(b)) throw new Error('块 B' + b + ' 含复合边或复合面，不能做 O 型切分');""")
rep("    createBlockOnSolid(sid) {",
"""    createBlockPts(P, group) {
      return this.commit('创建块', () => this._addBlock(P.map(p => this._addVertex(p)), group));
    }
    // Magix3D newStructuredTopoOnGeometry: block on a box-like solid, vertices on its 8 points, edges on its
    // curves, faces on its surfaces
    createStructuredOnSolid(sid) {
      const g = this.geom, s = g.solids[sid];
      if (!s) throw new Error('没有这个几何体');
      if (s.points.length !== 8 || s.curves.length !== 12 || s.surfs.length !== 6) throw new Error('几何体 V' + sid + ' 不是 8 点 12 线 6 面的六面体形状，不能建带关联的结构块');
      return this.commit('在几何体上建结构块', () => {
        const st = this.st, c = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], left = s.points.slice();
        const v = c.map(q => {
          const p = [0, 1, 2].map(k => s.bbox[q[k]][k]);
          left.sort((x, y) => V.dist(g.points[x].p, p) - V.dist(g.points[y].p, p));
          const pid = left.shift();
          return this._addVertex(g.points[pid].p, { t: 'P', id: pid });
        });
        const bid = this._addBlock(v, 'V' + sid), bv = st.blocks[bid].v, pt = x => st.verts[x].a.id;
        for (const prs of DIRS) for (const [i, j] of prs) {
          const cv = s.curves.find(cid => g.curves[cid].ends.includes(pt(bv[i])) && g.curves[cid].ends.includes(pt(bv[j])));
          if (cv == null) throw new Error('几何体的角点之间缺少对应的边线，不是六面体形状');
          st.eA[ekey(bv[i], bv[j])] = { t: 'C', id: cv };
        }
        for (const q of FACES) {
          const ps = q.map(i => pt(bv[i]));
          const sf = s.surfs.find(f => ps.every(p => g.surfaces[f].curves.some(cid => g.curves[cid].ends.includes(p))));
          if (sf == null) throw new Error('几何体的角点之间缺少对应的面，不是六面体形状');
          st.fA[fkey(q.map(i => bv[i]))] = sf;
        }
        return bid;
      });
    }
    createBlockOnSolid(sid) {""")
open(p,'w',encoding='utf-8').write(s)
print('ok')
