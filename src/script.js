(function (G) {
  'use strict';
  const BH = G.BH, V = BH.V, ekey = BH.ekey, fkey = BH.fkey, parseKey = BH.parseKey;

  BH.SCRIPT_HELP = [
    '脚本是 JavaScript，可用 await；实体用名字引用：',
    '  顶点 N3  边 E1-2  块面 F1-2-3-4  块 B1  几何点 P0  几何线 C0  几何面 S6  几何体 V0',
    '',
    '【查找，返回名字】',
    '  bh.vertexAt(p) bh.edgeAt(p) bh.faceAt(p) bh.blockAt(p)      离点 p=[x,y,z] 最近的实体',
    '  bh.edgeBetween(N1,N2)   两个顶点之间的边',
    '  bh.vertices(f) bh.edges(f) bh.faces(f) bh.boundaryFaces(f) bh.blocks(f)   f(中心点, 信息) 返回 true 的实体',
    '  bh.surfaces({type:"cyl",axis:"z",r:0.2}) bh.curves({type:"circle",closed:true}) bh.points() bh.solids()',
    '  bh.surfaceAt(p) bh.curveAt(p) bh.pointAt(p) bh.surfaceInfo(S) bh.curveInfo(C) bh.closestOn(S或C,p) → {p,d} bh.curvePoint(C,s)',
    '  bh.pos(N) bh.center(实体) bh.bbox(V?) bh.assoc(实体) bh.edgeLength(E) bh.describe() bh.counts()',
    '【几何】 await bh.importStep(文件名,{deflection}) bh.reset() bh.clearGeometry()',
    '         bh.joinSurfaces([S]) bh.joinCurves([C])   把碎面 / 首尾相连的碎线合并成一个几何面 / 线，返回新名字',
    '【建块】 bh.blockOnSolid(V?,{mode:"box|structured|ogrid",ratio,n}) bh.block(min,max,组名?) bh.blockFromVertices([8个N]) bh.extrude(F,距离,层数)',
    '         bh.copyBlocks([B],组名?,[dx,dy,dz]?) bh.extractBlocks([B],组名)',
    '【切分】 bh.split(E,比例,起点N?,{only:[B或二维F]}) bh.splitAt(E,点或实体名,{only}) bh.extendSplit(B或F,边上的N) bh.splitEdgeOnly(E,比例)',
    '         bh.ogrid([B],[排除F],比例,层数,{propagate:true}) bh.unrefine(B,E,系数)',
    '【删改】 bh.deleteBlocks([B]) bh.deleteEntities([N/E/F/B],{keepLower}) bh.glue(容差,[N]?) bh.insertHole([F])',
    '         bh.mergeVertices(保留N,并入N,取中点?) bh.fuseEdges(E1,E2,取中点?) bh.fuseFaces(F1,F2,取中点?)  同一块内合并得到退化块',
    '         bh.fuseBlocks(B1,B2) bh.joinEdges(E1,E2)',
    '【分组】 bh.setGroup([N/E/F/B],组名) bh.addToGroup(…,组名) bh.removeFromGroup(…,组名) bh.groups()',
    '【二维】 bh.vertex(p或P) bh.edge(N1,N2) bh.edge(C) bh.face([4个N]) bh.face(S,{mode:"structured|free",assoc}) bh.faces2D()',
    '         bh.ogridFaces([F],[排除E],比例,层数) bh.revolve(O型线E或null,"quarter|half|full",比例)',
    '【顶点】 bh.moveVertex(N,p,投影?) bh.moveVertices([N],[p],投影?) bh.setCoord([N],{x,y,z}) bh.align([N],N1,N2) bh.alignOnSurface(N,点1,点2,S) bh.project([N]?)',
    '【变换】 bh.translate([dx,dy,dz],[B或N]?) bh.rotate("z"或[方向],角度,[实体]?,{center}) bh.scale(k,[实体]?,中心?) bh.mirror("x"或[法向],[实体]?,平面上一点?)',
    '【关联】 bh.associate([N/E/F],目标P/C/S,移动=true) bh.unassociate([…])',
    '         bh.autoAssociate(容差,移动) bh.autoAssocVertices(容差,[N]?,移动) bh.autoAssocEdges([E]?) bh.autoAssocFaces([F]?)',
    '         bh.setEdgeShape([E],"chord|smooth|section",{parallel:false,normal:[x,y,z]}) → {set,skipped}   关联到几何面的边的形状：',
    '                 chord 两端连线投到面上（默认）；smooth 沿面走光顺线，在顶点处和同一条线上的邻边切向连续；',
    '                 section 过两端、包含 normal 方向（默认取弦中点处的面法向）的平面和几何面的交线。',
    '                 没有关联的边跟随同一个四边形面对边的同形状曲面边（O 型内圈跟着壁面弯）；parallel 连同平行边一起设。',
    '                 每种形状只用它自己的算法：算不出来就报错，不会换成别的形状',
    '         bh.setEdgeShape([E],"ortho",{from:N或[N],depth,normal?})   壁面正交（Magix3D 的 orthogonalité à la paroi）：没有关联或关联到几何面的边，',
    '                 从贴壁的顶点 from 沿壁面法向直走 depth，再用二次 Bezier 曲线接到另一端。法向默认取 from 所关联几何面在该点的法向，',
    '                 from 没有关联到几何面时要用 normal 给出',
    '【离散】 bh.setDefaultN(n) bh.setN([E],n) bh.setSize(尺寸,[E]?)',
    '         bh.setLaw([E],{type:"uni|geo|bigeo|hyp|beta",r,r2,s1,s2,beta},{parallel:true,from:N}) bh.reverseLaw([E])',
    '         等比 geo 给 r 是固定公比；给 s1 是固定首长（公比由每条边的长度和段数算出，超出 0.25 ~ 4 报错）',
    '【网格】 bh.mesh([B]?) bh.smooth(迭代) bh.clearMesh() bh.meshStats() bh.surfaceDeviation()',
    '【导出】 bh.exportBDF(文件名,{E,nu,rho}) bh.exportVTK(文件名)',
    '         bh.exportMSH(文件名,{scale,bc:{组名:"wall|velocity-inlet|pressure-inlet|mass-flow-inlet|pressure-outlet|outflow|symmetry"}}) bh.exportCGNS(文件名,{scale,bc})',
    '【其他】 bh.undo() bh.redo() bh.print(…) bh.assert(条件,说明)'
  ].join('\n');

  // ---------- stepping: let the page draw between the commands of a running script ----------
  // A script calls its commands synchronously and synchronous code gives the browser no chance to draw, so the view
  // would only change when the whole script is done. BH.steppable rewrites every command call
  //     bh.cmd(…)   →   bh._keep(bh.cmd(…), await bh._yield())
  // wherever an await is allowed (the top level of the script, loops and blocks there, async functions). The command
  // runs first, then the host draws and waits for the paint (host.tick), then the value of the command is handed on.
  // Calls inside ordinary callbacks (forEach, map, a plain function) cannot wait and stay as they are: they run as
  // before and become visible at the next call that can wait. No line break is added, so the line numbers of error
  // messages still match the script. Text that cannot be scanned safely is returned unchanged.
  // A long operation (mesh, smooth, exportBDF, surfaceDeviation) is called there in its slicing form bh.$name, which
  // lets the page draw and react while it runs (see drive in createScriptAPI).
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const compiles = src => { try { new AsyncFunction('bh', 'V', src); return true; } catch (e) { return false; } };
  // keywords after which a "/" starts a regular expression, not a division
  const EXPR_KW = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
  // [start, end) of every bh.<name>(…) call in the code of a script (not in strings, templates, comments, regular
  // expressions); null when a literal is not closed or the brackets do not match
  function commandCalls(code, names) {
    const calls = [], stack = [], n = code.length, site = /(bh\s*\.\s*)([A-Za-z_$][\w$]*)\s*\(/y;
    let i = 0, value = false, last = -1;   // value: the previous token ends an expression; last: index of its last character
    const template = () => {   // from inside a template literal to its end or to the code of the next ${
      for (; i < n; i++) {
        const c = code[i];
        if (c === '\\') i++;
        else if (c === '`') { i++; value = true; return true; }
        else if (c === '$' && code[i + 1] === '{') { i += 2; stack.push({ c: '`' }); value = false; return true; }
      }
      return false;
    };
    while (i < n) {
      const c = code[i], d = code[i + 1];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
      if (c === '/' && d === '/') { while (i < n && code[i] !== '\n') i++; continue; }
      if (c === '/' && d === '*') { const e = code.indexOf('*/', i + 2); if (e < 0) return null; i = e + 2; continue; }
      const at = i;
      if (c === '"' || c === "'") {
        for (i++; i < n && code[i] !== c; i++) { if (code[i] === '\\') i++; else if (code[i] === '\n') return null; }
        if (i >= n) return null;
        i++; value = true;
      } else if (c === '`') {
        i++; if (!template()) return null;
      } else if (c === '/' && !value) {
        let cls = false;
        for (i++; i < n && (cls || code[i] !== '/'); i++) {
          if (code[i] === '\\') i++; else if (code[i] === '\n') return null; else if (code[i] === '[') cls = true; else if (code[i] === ']') cls = false;
        }
        if (i >= n) return null;
        i++; while (i < n && /[a-z]/.test(code[i])) i++;
        value = true;
      } else if (/[\w$\u0080-\uffff]/.test(c)) {
        const member = last >= 0 && code[last] === '.' && code.slice(last - 2, last + 1) !== '...';
        site.lastIndex = i;
        const m = /[0-9]/.test(c) || member ? null : site.exec(code);
        if (m && names.has(m[2])) {
          i += m[0].length; stack.push({ c: '(', call: calls.length }); calls.push([at, -1, at + m[1].length, m[2]]); value = false;
        } else {
          const word = (/[0-9]/.test(c) ? /[\w$.]+/y : /[\w$\u0080-\uffff]+/y);
          word.lastIndex = i; const w = word.exec(code)[0];
          i += w.length; value = member || !EXPR_KW.has(w);
        }
      } else if (c === '(' || c === '[' || c === '{') {
        stack.push({ c }); i++; value = false;
      } else if (c === ')' || c === ']' || c === '}') {
        const top = stack.pop();
        if (!top) return null;
        i++;
        if (top.c === '`') { if (c !== '}' || !template()) return null; }
        else {
          if (top.c !== { ')': '(', ']': '[', '}': '{' }[c]) return null;
          if (top.call !== undefined) calls[top.call][1] = i;
          value = c !== '}';
        }
      } else { i++; value = false; }
      last = i - 1;
    }
    return stack.length ? null : calls;
  }
  // names: the commands; slow: the long operations (commands or queries), which are called in their slicing form
  //     bh.mesh(…)              →   bh._keep(await bh.$mesh(…), await bh._yield())
  //     bh.surfaceDeviation()   →   bh._keep(await bh.$surfaceDeviation())
  function withYields(code, calls, names, slow) {
    const ins = [];
    for (const [s, e, ns, name] of calls) {
      const sl = slow.has(name);
      ins.push([s, sl ? 'bh._keep(await ' : 'bh._keep('], [e, names.has(name) ? ', await bh._yield())' : ')']);
      if (sl) ins.push([ns, '$']);
    }
    ins.sort((a, b) => b[0] - a[0]);
    for (const [p, t] of ins) code = code.slice(0, p) + t + code.slice(p);
    return code;
  }
  BH.steppable = function (code, names, slow) {
    names = names instanceof Set ? names : new Set(names);
    slow = slow instanceof Set ? slow : new Set(slow || []);
    const calls = commandCalls(code, new Set([...names, ...slow]));
    if (!calls || !calls.length || !compiles(code)) return code;
    const all = withYields(code, calls, names, slow);
    if (compiles(all)) return all;
    // some calls sit where an await is not allowed: keep the others
    const some = withYields(code, calls.filter(c => compiles(withYields(code, [c], names, slow))), names, slow);
    return compiles(some) ? some : code;
  };

  // host: { loadGeometry(name, opts) async, download(name, text), print(text), reset(), changed(), step(line, name), tick() async,
  //         progress(name, {done, total, unit} | null), breathe() async }
  BH.createScriptAPI = function (model, host) {
    host = host || {};
    const rec = [], bh = { recorded: rec };
    let depth = 0;
    let stepping = false, undrawn = false;   // a script is running with stepping on; a command finished that the host has not drawn yet
    const waitable = new Set();              // the synchronous commands, see BH.steppable
    const slow = new Set();                  // the long operations: bh.$name runs them in slices, see drive
    // Runs a long operation (a generator, see BH.drain in mesh.js). A small job, or a host that cannot draw, gets it
    // done at once and the result is returned as usual. A big job is run in slices of SLICE ms: between two slices
    // the host shows how far it is (host.progress) and lets the page draw and react (host.breathe); the result
    // then comes as a promise.
    const SLICE = 40;
    function drive(name, gen) {
      let s = gen.next();
      if (s.done) return s.value;
      if (!s.value.big || !host.breathe) return BH.drain(gen);
      return (async () => {
        let t = -Infinity;
        try {
          for (;;) {
            if (performance.now() - t > SLICE) {
              if (host.progress) host.progress(name, s.value);
              await host.breathe();
              t = performance.now();
            }
            s = gen.next();
            if (s.done) return s.value;
          }
        } finally { if (host.progress) host.progress(name, null); }
      })();
    }
    const fmtArg = a => a === undefined ? 'undefined' : JSON.stringify(a);
    function push(line) { rec.push(line); if (host.changed) host.changed(); }
    // steps: the command as a generator (a long operation); bh.name runs it at once, bh.$name in slices
    function def(name, fn, isAsync, steps) {
      if (steps) fn = (...args) => BH.drain(steps(...args));
      if (!isAsync) waitable.add(name);
      const command = call => function (...args) {
        const done = v => {
          if (depth === 0) {
            const a = args.slice();
            while (a.length && a[a.length - 1] === undefined) a.pop();
            const line = (isAsync ? 'await ' : '') + 'bh.' + name + '(' + a.map(fmtArg).join(', ') + ');';
            if (name === 'reset') rec.length = 0;
            push(line);
            if (host.step) host.step(line, name);
            undrawn = true;
          }
          return v;
        };
        depth++;
        let r;
        try { r = call(args); } finally { depth--; }
        // an asynchronous command can wait for the host by itself
        return r && typeof r.then === 'function' ? r.then(done).then(v => { const t = bh._yield(); return t ? t.then(() => v) : v; }) : done(r);
      };
      bh[name] = command(args => fn(...args));
      if (steps) { slow.add(name); bh['$' + name] = command(args => drive(name, steps(...args))); }
    }
    bh._keep = v => v;
    bh._yield = () => { if (stepping && undrawn && host.tick) { undrawn = false; return host.tick(); } };
    bh.steppable = code => BH.steppable(code, waitable, slow);
    bh.note = text => push('// ' + text);
    bh.setRecorded = lines => { rec.length = 0; lines.forEach(l => rec.push(l)); if (host.changed) host.changed(); };
    bh.clearRecorded = () => { rec.length = 0; if (host.changed) host.changed(); };

    // ---------- names ----------
    const list = x => x == null ? [] : (Array.isArray(x) ? x : [x]);
    const vName = id => 'N' + id, bName = id => 'B' + id;
    const eName = k => 'E' + k.replace(/_/g, '-'), fName = k => 'F' + k.replace(/_/g, '-');
    const bad = (x, what) => new Error('找不到' + what + '：' + x);
    function vId(x) {
      const id = typeof x === 'number' ? x : (/^N\d+$/.test(String(x)) ? +String(x).slice(1) : NaN);
      if (!model.st.verts[id]) throw bad(x, '顶点');
      return id;
    }
    function bId(x) {
      const id = typeof x === 'number' ? x : (/^B\d+$/.test(String(x)) ? +String(x).slice(1) : NaN);
      if (!model.st.blocks[id]) throw bad(x, '块');
      return id;
    }
    function eKey(x) {
      const s = String(x);
      if (!/^E\d+-\d+$/.test(s)) throw bad(x, '边');
      const n = s.slice(1).split('-').map(Number), k = ekey(n[0], n[1]);
      if (!model.derive().edges.has(k)) throw bad(x, '边');
      return k;
    }
    function fKey(x) {
      const s = String(x);
      if (!/^F\d+(-\d+){2,3}$/.test(s)) throw bad(x, '块面');
      const k = fkey(s.slice(1).split('-').map(Number));
      if (!model.derive().faces.has(k)) throw bad(x, '块面');
      return k;
    }
    function gRef(x) {
      const s = String(x), m = /^([PCS])(\d+)$/.exec(s);
      if (!m) throw bad(x, '几何点/线/面');
      const arr = { P: model.geom.points, C: model.geom.curves, S: model.geom.surfaces }[m[1]];
      if (!arr[+m[2]]) throw bad(x, '几何实体');
      if (arr[+m[2]].dead) throw new Error(s + ' 已被合并到别的几何实体里');
      return { t: m[1], id: +m[2] };
    }
    function solidId(x) {
      const id = typeof x === 'number' ? x : (/^V\d+$/.test(String(x)) ? +String(x).slice(1) : NaN);
      if (!model.geom.solids[id]) throw bad(x, '几何体');
      return id;
    }
    function topoSel(ents) {
      const s = { verts: [], edges: [], faces: [], blocks: [] };
      for (const e of list(ents)) {
        const c = typeof e === 'number' ? 'N' : String(e)[0];
        if (c === 'N') s.verts.push(vId(e)); else if (c === 'E') s.edges.push(eKey(e));
        else if (c === 'F') s.faces.push(fKey(e)); else if (c === 'B') s.blocks.push(bId(e));
        else throw bad(e, '拓扑实体');
      }
      return s;
    }
    const vidsOf = ents => { const s = topoSel(ents), D = model.derive(); return [...new Set(model.blockVerts(s.blocks).concat(s.verts, s.edges.flatMap(parseKey), s.faces.flatMap(k => D.faces.get(k).loop)))]; };
    const vp = id => model.st.verts[id].p;
    const fCenter = k => V.mean(model.derive().faces.get(k).loop.map(vp));
    const bCenter = id => V.mean(model.st.blocks[id].v.map(vp));
    const eMid = k => { const pl = model.edgePolyline(k, 2); return pl[pl.length >> 1]; };

    function oneStep(fn) {
      const snap = JSON.stringify(model.st), mesh0 = model.mesh, n0 = model.undoStack.length;
      try {
        const r = fn();
        if (model.undoStack.length > n0) { model.undoStack.length = n0; model.undoStack.push({ st: snap, mesh: mesh0 }); }
        return r;
      } catch (e) {
        model.st = JSON.parse(snap); model._d = null; model.mesh = mesh0; model.undoStack.length = n0;
        throw e;
      }
    }

    // ---------- queries (not recorded) ----------
    function nearest(items, p, what) {
      let best = null, bd = Infinity;
      for (const [name, d] of items) if (d < bd) { bd = d; best = name; }
      if (best == null) throw new Error('没有可选的' + what);
      return best;
    }
    function segDist(p, a, b) {
      const ab = V.sub(b, a), l2 = V.dot(ab, ab), t = l2 > 0 ? Math.min(1, Math.max(0, V.dot(V.sub(p, a), ab) / l2)) : 0;
      return V.dist(p, V.lerp(a, b, t));
    }
    bh.vertexAt = p => nearest(Object.keys(model.st.verts).map(id => [vName(id), V.dist(vp(id), p)]), p, '顶点');
    bh.edgeAt = p => nearest([...model.derive().edges.keys()].map(k => {
      const pl = model.edgePolyline(k, 16);
      let d = Infinity;
      for (let i = 0; i + 1 < pl.length; i++) d = Math.min(d, segDist(p, pl[i], pl[i + 1]));
      return [eName(k), d];
    }), p, '边');
    bh.faceAt = p => nearest([...model.derive().faces.keys()].map(k => [fName(k), V.dist(fCenter(k), p)]), p, '块面');
    // length of an edge along its actual shape (the length the laws with an imposed first length work on)
    bh.edgeLength = x => model.edgeLength(eKey(x));
    bh.edgeBetween = (a, b) => { const k = ekey(vId(a), vId(b)); if (!model.derive().edges.has(k)) throw new Error('这两个顶点之间没有边：' + a + ' ' + b); return eName(k); };
    bh.blockAt = p => nearest(Object.keys(model.st.blocks).map(id => [bName(id), V.dist(bCenter(id), p)]), p, '块');
    bh.vertices = f => Object.keys(model.st.verts).filter(id => !f || f(vp(id).slice(), { name: vName(id), assoc: bh.assoc(vName(id)) })).map(vName);
    bh.edges = f => [...model.derive().edges.values()].filter(e => !f || f(eMid(e.key), { name: eName(e.key), a: vp(e.a).slice(), b: vp(e.b).slice(), n: model.N(e.key), blocks: e.blocks.map(bName) })).map(e => eName(e.key));
    const faceList = (f, onlyBoundary) => [...model.derive().faces.values()].filter(x => (!onlyBoundary || x.blocks.length === 1) &&
      (!f || f(fCenter(x.key), { name: fName(x.key), boundary: x.blocks.length === 1, blocks: x.blocks.map(bName), verts: x.loop.map(vName) }))).map(x => fName(x.key));
    bh.faces = f => faceList(f, false);
    bh.boundaryFaces = f => faceList(f, true);
    bh.blocks = f => Object.keys(model.st.blocks).filter(id => !f || f(bCenter(id), { name: bName(id), group: model.st.blocks[id].g, verts: model.st.blocks[id].v.map(vName) })).map(bName);

    const live = x => !x.dead;
    const AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    const axisVec = a => typeof a === 'string' ? AX[a.toLowerCase()] : V.norm(a);
    const close = (a, b) => Math.abs(a - b) <= 1e-3 * Math.max(Math.abs(a), Math.abs(b), 1e-30);
    function surfInfo(s) {
      const f = s.fit;
      return { name: 'S' + s.id, type: f.type, exact: f.type !== 'mesh' || !!(BH.exactKernel && (s.occ != null || (s.partRef && s.partRef.some(x => x.occ != null)))), r: f.r, axis: f.a || f.n, origin: f.o, center: s.center.slice(), bbox: s.bbox, solid: 'V' + s.solid,
        curves: s.curves.filter(c => !model.geom.curves[c].dead).map(c => 'C' + c), parts: (s.parts || []).map(p => 'S' + p) };
    }
    function curveInfo(c) {
      return { name: 'C' + c.id, type: c.type, closed: c.closed, length: c.length, r: c.prm ? c.prm.r : undefined, center: V.mean(c.pts),
        surfaces: c.surfs.map(s => 'S' + s), ends: c.ends.map(p => 'P' + p), solid: 'V' + c.solid, parts: (c.parts || []).map(p => 'C' + p) };
    }
    function match(info, flt) {
      if (!flt) return true;
      if (typeof flt === 'function') return !!flt(info);
      if (flt.type && info.type !== flt.type) return false;
      if (flt.r != null && !(info.r != null && close(info.r, flt.r))) return false;
      if (flt.closed != null && info.closed !== flt.closed) return false;
      if (flt.axis && !(info.axis && Math.abs(V.dot(V.norm(info.axis), axisVec(flt.axis))) > 0.999)) return false;
      return true;
    }
    bh.surfaces = flt => model.geom.surfaces.filter(live).map(surfInfo).filter(i => match(i, flt)).map(i => i.name);
    bh.curves = flt => model.geom.curves.filter(live).map(curveInfo).filter(i => match(i, flt)).map(i => i.name);
    bh.points = f => model.geom.points.filter(p => !f || f(p.p.slice())).map(p => 'P' + p.id);
    bh.solids = () => model.geom.solids.map(s => 'V' + s.id);
    bh.surfaceInfo = x => surfInfo(model.geom.surfaces[gRef(x).id]);
    bh.curveInfo = x => curveInfo(model.geom.curves[gRef(x).id]);
    bh.surfaceAt = p => nearest(model.geom.surfaces.filter(live).map(s => ['S' + s.id, BH.surfClosest(s, p).d]), p, '几何面');
    bh.curveAt = p => nearest(model.geom.curves.filter(live).map(c => ['C' + c.id, BH.curveProject(c, p).d]), p, '几何线');
    // nearest point of a geometric surface or curve (the same projection the associations use)
    bh.closestOn = (x, p) => {
      const r = gRef(x);
      if (r.t === 'P') throw new Error('closestOn 需要几何面或几何线');
      const q = r.t === 'S' ? BH.surfProject(model.geom.surfaces[r.id], p) : BH.curveProject(model.geom.curves[r.id], p).p;
      return { p: q, d: V.dist(p, q) };
    };
    // point of a geometric curve at the fraction s (0..1) of its length
    bh.curvePoint = (x, s) => { const r = gRef(x); if (r.t !== 'C') throw bad(x, '几何线'); return BH.curveEval(model.geom.curves[r.id], s); };
    bh.pointAt = p => nearest(model.geom.points.map(q => ['P' + q.id, V.dist(q.p, p)]), p, '几何点');
    bh.pos = x => { const c = String(x)[0]; return c === 'P' ? model.geom.points[gRef(x).id].p.slice() : vp(vId(x)).slice(); };
    bh.center = x => {
      const c = typeof x === 'number' ? 'N' : String(x)[0];
      if (c === 'N' || c === 'P') return bh.pos(x);
      if (c === 'E') return eMid(eKey(x));
      if (c === 'F') return fCenter(fKey(x));
      if (c === 'B') return bCenter(bId(x));
      if (c === 'S') return model.geom.surfaces[gRef(x).id].center.slice();
      if (c === 'C') return V.mean(model.geom.curves[gRef(x).id].pts);
      throw bad(x, '实体');
    };
    bh.bbox = x => {
      const b = x == null ? model.geom.bbox : model.geom.solids[solidId(x)].bbox;
      if (!b) throw new Error('没有几何');
      return { min: b[0].slice(), max: b[1].slice() };
    };
    bh.assoc = x => {
      const c = typeof x === 'number' ? 'N' : String(x)[0], st = model.st;
      const a = c === 'N' ? st.verts[vId(x)].a : c === 'E' ? st.eA[eKey(x)] : null;
      if (c === 'F') { const s = st.fA[fKey(x)]; return s != null ? 'S' + s : null; }
      return a ? a.t + a.id : null;
    };
    bh.counts = () => ({
      solids: model.geom.solids.length, surfaces: model.geom.surfaces.length, curves: model.geom.curves.length, points: model.geom.points.length,
      blocks: Object.keys(model.st.blocks).length, vertices: Object.keys(model.st.verts).length, faces2D: Object.keys(model.st.f2 || {}).length
    });
    const f4 = x => +(+x).toPrecision(6);
    const p4 = p => '(' + p.map(f4).join(', ') + ')';
    bh.describe = () => {
      const L = [], g = model.geom;
      g.solids.forEach(s => L.push('V' + s.id + ' ' + s.file + ' 范围 ' + p4(s.bbox[0]) + ' ~ ' + p4(s.bbox[1])));
      g.surfaces.filter(live).map(surfInfo).forEach(i => L.push(i.name + ' ' + i.type + (i.r ? ' r=' + f4(i.r) : '') + (i.axis ? ' 轴/法向 ' + p4(i.axis) : '') + ' 中心 ' + p4(i.center) + (i.parts.length ? ' 由 ' + i.parts.join(',') + ' 合并' : '')));
      g.curves.filter(live).map(curveInfo).forEach(i => L.push(i.name + ' ' + i.type + (i.closed ? ' 闭合' : '') + (i.r ? ' r=' + f4(i.r) : '') + ' 长 ' + f4(i.length) + ' 邻面 ' + i.surfaces.join(',') + ' 中心 ' + p4(i.center) + (i.parts.length ? ' 由 ' + i.parts.join(',') + ' 合并' : '')));
      g.points.forEach(p => L.push('P' + p.id + ' ' + p4(p.p)));
      return L.join('\n');
    };
    function statsOf(mesh) {
      return { nodes: mesh.nn, hexa: mesh.ne, quads: mesh.nq || 0, qmin: mesh.qmin, qavg: mesh.qavg, negative: mesh.nneg, blocks: Object.keys(mesh.blockInfo).length };
    }
    bh.meshStats = () => { if (!model.mesh) throw new Error('请先生成网格'); return statsOf(model.mesh); };
    // largest distance between boundary mesh nodes and the surface their block face is associated with.
    // exact: every one of those surfaces was measured as the original geometry (analytic form or B-Rep);
    // false when a free-form surface could only be measured on its tessellation (no geometry kernel)
    // The result is kept with the mesh it was measured on (projecting on free-form surfaces is slow), until the
    // node positions change.
    const devKept = new WeakMap();
    function* deviationSteps() {
      const mesh = model.mesh;
      if (!mesh) throw new Error('请先生成网格');
      let sig = 0;
      for (let i = 0; i < mesh.X.length; i++) sig += mesh.X[i] * ((i % 7) + 1);
      const kept = devKept.get(mesh);
      if (kept && kept.sig === sig) return kept.res;
      const analytic = s => s.fit.type === 'plane' || s.fit.type === 'cyl' || s.fit.type === 'sphere';
      let dev = 0, n = 0, exact = true, total = 0, hard = 0;
      for (const g of mesh.fgrid.values()) if (g.surf != null) { total += g.ids.length; if (!analytic(model.geom.surfaces[g.surf])) hard += g.ids.length; }
      yield { done: 0, total, unit: '节点', big: hard > BH.LONG.dev };
      for (const g of mesh.fgrid.values()) {
        if (g.surf == null) continue;
        const s = model.geom.surfaces[g.surf], f = s.fit;
        if (!surfInfo(s).exact) exact = false;
        yield { done: n, total, unit: '节点' };
        for (const id of g.ids) {
          const p = [mesh.X[3 * id], mesh.X[3 * id + 1], mesh.X[3 * id + 2]];
          let d;
          if (f.type === 'plane') d = Math.abs(V.dot(V.sub(p, f.o), f.n));
          else if (f.type === 'cyl') { const q = V.sub(p, f.o); d = Math.abs(V.len(V.sub(q, V.mul(f.a, V.dot(q, f.a)))) - f.r); }
          else if (f.type === 'sphere') d = Math.abs(V.dist(p, f.o) - f.r);
          else d = V.dist(p, BH.surfProject(s, p));
          if (d > dev) dev = d;
          n++;
        }
      }
      const res = { max: dev, nodes: n, exact };
      devKept.set(mesh, { sig, res });
      return Object.assign({}, res);
    }
    bh.surfaceDeviation = () => Object.assign({}, BH.drain(deviationSteps()));
    slow.add('surfaceDeviation');
    bh.$surfaceDeviation = () => drive('surfaceDeviation', deviationSteps());
    bh.print = (...a) => { const t = a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); if (host.print) host.print(t); return t; };
    bh.assert = (cond, msg) => { if (!cond) throw new Error('检查未通过：' + (msg || '')); bh.print('通过：' + (msg || '')); };
    bh.help = () => BH.SCRIPT_HELP;

    // ---------- commands (recorded) ----------
    def('importStep', (name, opts) => {
      if (!host.loadGeometry) throw new Error('当前环境不能导入几何');
      return host.loadGeometry(name, opts || {});
    }, true);
    def('reset', () => {
      model.clearGeometry();
      model.loadState(BH.emptyState());
      if (host.reset) host.reset();
    });
    def('clearGeometry', () => { model.clearGeometry(); if (host.reset) host.reset(); });
    const join = (t, what) => ents => {
      const ids = list(ents).map(x => { const r = gRef(x); if (r.t !== t) throw bad(x, what); return r.id; });
      const id = model.joinGeometry(t, ids);
      if (host.geometryChanged) host.geometryChanged();
      return t + id;
    };
    def('joinSurfaces', join('S', '几何面'));
    def('joinCurves', join('C', '几何线'));

    // opts.mode: 'box' (bounding box, no association) | 'structured' (associated with the points / curves / surfaces
    // of a box-like solid) | 'ogrid' (cylinder or sphere, opts.ratio, opts.n layers)
    def('blockOnSolid', (v, opts) => {
      if (!model.geom.solids.length) throw new Error('请先导入几何');
      const mode = (opts && opts.mode) || 'box';
      if (mode === 'box') return bName(v == null ? model.createBlockBox(model.geom.bbox[0], model.geom.bbox[1], '') : model.createBlockOnSolid(solidId(v)));
      const sid = v == null ? 0 : solidId(v);
      if (mode === 'structured') return bName(model.createStructuredOnSolid(sid));
      if (mode !== 'ogrid') throw new Error('未知建块方式 ' + mode);
      const r = ogridOnSolid(sid, opts.ratio, opts.n);
      return { ring: r.ring.map(bName), inner: r.inner.map(bName) };
    });
    def('block', (mn, mx, group) => {
      if (!(mx[0] > mn[0] && mx[1] > mn[1] && mx[2] > mn[2])) throw new Error('最大值必须大于最小值');
      return bName(model.createBlockBox(mn, mx, group || ''));
    });
    def('blockFromVertices', vs => bName(model.createBlockFromVertices(list(vs).map(vId))));
    def('extrude', (f, dist, n) => bName(model.extrudeFace(fKey(f), dist, n)));
    // opts.only = [B / 2D face F]: cut only these (Magix3D splitBlocks / splitFaces); without it the whole sheet (splitAllBlocks)
    def('split', (e, t, from, opts) => {
      const k = eKey(e), [a, b] = parseKey(k);
      if (from != null) { const o = vId(from); if (o !== a && o !== b) throw new Error('起点不是这条边的端点'); if (o === b) t = 1 - t; }
      let allow = null;
      if (opts && opts.only) { allow = { blocks: [], faces: [] }; for (const x of list(opts.only)) { if (String(x)[0] === 'B') allow.blocks.push(bId(x)); else allow.faces.push(f2Id(x)); } }
      const r = model.splitEdge(k, t, allow);
      return { blocks: r.blocks.map(bName), faces: r.faces.map(f2Name), vertices: r.verts.map(vName) };
    });
    // p: a point [x,y,z], or the name of a vertex / geometric entity whose centre gives the position
    def('splitAt', (e, p, opts) => {
      const k = eKey(e), [a, b] = parseKey(k), ab = V.sub(vp(b), vp(a));
      return bh.split(e, V.dot(V.sub(pointOf(p), vp(a)), ab) / V.dot(ab, ab), undefined, opts);
    });
    def('ogrid', (blocks, excl, k, n, opts) => {
      const r = model.ogrid(list(blocks).map(bId), list(excl).map(fKey), k, n, !!(opts && opts.propagate));
      return { ring: r.ring.map(bName), inner: r.inner.map(bName) };
    });
    def('deleteBlocks', blocks => { model.deleteBlocks(list(blocks).map(bId)); });
    // drop may be a list: all of them are fused into keep (needed to collapse a face of a block to a point)
    def('mergeVertices', (keep, drop, mid) => { model.fuseVertexPairs(list(drop).map(d => [vId(keep), vId(d)]), !!mid); });
    def('glue', (tol, vs) => model.mergeCoincident(tol, list(vs).map(vId)));
    def('setGroup', (ents, name) => {
      const sel = topoSel(ents);
      if (!sel.blocks.length && !sel.verts.length && !sel.edges.length && !sel.faces.length) throw new Error('请先选择块');
      model.editGroup('set', sel, String(name || ''));
    });

    // ---------- block editing (Magix3D topology commands) ----------
    const f2Id = x => { const k = fKey(x), id = Object.keys(model.st.f2).find(i => fkey(model.st.f2[i].v) === k); if (id == null) throw new Error(x + ' 不是二维面'); return +id; };
    const f2Name = id => fName(fkey(model.st.f2[id].v));
    const pointOf = x => Array.isArray(x) ? x : bh.center(x);
    def('fuseEdges', (e1, e2, mid) => { model.fuseEdges(eKey(e1), eKey(e2), !!mid); });
    def('fuseFaces', (f1, f2, mid) => { model.fuseFaces(fKey(f1), fKey(f2), !!mid); });
    def('insertHole', fs => model.insertHole(list(fs).map(fKey)));
    def('copyBlocks', (blocks, group, offset) => model.copyBlocks(list(blocks).map(bId), group == null ? null : String(group), offset || null).map(bName));
    def('extractBlocks', (blocks, group) => model.extractBlocks(list(blocks).map(bId), group == null ? null : String(group)).map(bName));
    def('addToGroup', (ents, name) => { model.editGroup('add', topoSel(ents), name); });
    def('removeFromGroup', (ents, name) => { model.editGroup('remove', topoSel(ents), name); });
    def('alignOnSurface', (v, p1, p2, s) => {
      const g = gRef(s);
      if (g.t !== 'S') throw new Error('目标必须是几何面');
      model.alignOnSurface(vId(v), pointOf(p1), pointOf(p2), g.id);
    });
    def('splitEdgeOnly', (e, t, from) => {
      const k = eKey(e), [a, b] = parseKey(k);
      if (from != null && vId(from) === b) t = 1 - t;
      return model.splitEdge(k, t, { blocks: [], faces: [] }).verts.map(vName);
    });
    def('extendSplit', (ent, v) => {
      const r = model.extendSplit(String(ent)[0] === 'B' ? { b: bId(ent) } : { f: f2Id(ent) }, vId(v));
      return { blocks: r.blocks.map(bName), faces: r.faces.map(f2Name), vertices: r.verts.map(vName) };
    });
    def('fuseBlocks', (b1, b2) => bName(model.fuseBlocks(bId(b1), bId(b2))));
    def('joinEdges', (e1, e2) => eName(model.joinEdges(eKey(e1), eKey(e2))));
    def('unrefine', (b, e, ratio) => { model.unrefineBlock(bId(b), eKey(e), ratio == null ? 2 : ratio); });
    def('vertex', p => vName(typeof p === 'string' ? model.createVertex(bh.pos(p), gRef(p)) : model.createVertex(p, null)));
    def('edge', (a, b) => eName(b == null ? model.createEdgeOnCurve(gRef(a).id) : model.createEdge(vId(a), vId(b))));
    def('face', (x, opts) => {
      opts = opts || {};
      if (Array.isArray(x)) return f2Name(model.createFace(x.map(vId), opts.group));
      const g = gRef(x);
      if (g.t !== 'S') throw new Error('需要 4 个顶点或 1 个几何面');
      return f2Name(model.createFaceOnSurface(g.id, opts.mode || 'structured', opts.assoc !== false, opts.group));
    });
    def('ogridFaces', (fs, excl, k, n) => {
      const r = model.ogridFaces(list(fs).map(f2Id), list(excl).map(eKey), k, n);
      return { ring: r.ring.map(f2Name), inner: r.inner.map(f2Name) };
    });
    def('revolve', (trace, portion, ratio) => model.revolve(trace == null ? null : eKey(trace), portion || 'quarter', ratio).map(bName));
    def('deleteEntities', (ents, opts) => model.deleteEntities(topoSel(ents), !!(opts && opts.keepLower)));
    bh.faces2D = () => Object.keys(model.st.f2).map(id => f2Name(+id));
    bh.groups = () => {
      const out = {};
      const add = (n, x) => (out[n] || (out[n] = [])).push(x);
      for (const id in model.st.blocks) model.blockGroups(+id).forEach(n => add(n, bName(id)));
      for (const n in model.st.grp || {}) { const g = model.st.grp[n]; g.v.forEach(v => add(n, vName(v))); g.e.forEach(k => add(n, eName(k))); g.f.forEach(k => add(n, fName(k))); }
      return out;
    };
    bh.chainOf = (a, b) => model._path(vId(a), vId(b)).map(vName);

    // Magix3D newTopoOGridOnGeometry: O-grid blocks in a cylinder (5 blocks) or a sphere (7 blocks)
    function ogridOnSolid(sid, ratio, n) {
      const g = model.geom, s = g.solids[sid], fs = s.surfs.map(i => g.surfaces[i]);
      const cyl = fs.filter(f => f.fit.type === 'cyl'), sph = fs.filter(f => f.fit.type === 'sphere'), pl = fs.filter(f => f.fit.type === 'plane');
      const sg = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      let P, r, isCyl = false;
      if (sph.length && sph.length === fs.length) {
        const f = sph[0].fit, d = f.r / Math.sqrt(3);
        r = f.r;
        P = [-1, 1].flatMap(z => sg.map(([x, y]) => V.add(f.o, [x * d, y * d, z * d])));
      } else if (cyl.length && pl.length === 2 && cyl.length + 2 === fs.length) {
        const f = cyl[0].fit, [u, w] = BH.geomInternals.basis(f.a);
        r = f.r; isCyl = true;
        const hs = pl.map(p => V.dot(V.sub(p.center, f.o), f.a)).sort((x, y) => x - y);
        // a corner of the block goes on a junction point of the end circle when there is one, so that no block edge straddles two curves
        let t0 = Math.PI / 4;
        const pt = s.points.map(i => g.points[i].p).find(p => Math.abs(V.dot(V.sub(p, f.o), f.a) - hs[0]) < 1e-6 * r);
        if (pt) { const d = V.sub(pt, f.o); t0 = Math.atan2(V.dot(d, w), V.dot(d, u)); }
        P = hs.flatMap(h => [0, 1, 2, 3].map(q => { const t = t0 + q * Math.PI / 2; return V.add(f.o, V.add(V.mul(f.a, h), V.add(V.mul(u, r * Math.cos(t)), V.mul(w, r * Math.sin(t))))); }));
      } else throw new Error('O 型建块只支持圆柱体（1 个柱面 + 2 个端面）和球体');
      return oneStep(() => {
        const b = model.createBlockPts(P, 'V' + sid), v = model.st.blocks[b].v;
        model.autoAssociateAll(0.02 * r, true);
        const excl = isCyl ? [fkey(v.slice(0, 4)), fkey(v.slice(4, 8))] : [];
        return model.ogrid([b], excl, ratio == null ? 0.5 : ratio, n || model.st.defN);
      });
    }

    def('moveVertex', (v, p, project) => { model.moveVertex(vId(v), p, !!project); });
    // several vertices in one step, each to its own position (Magix3D has no batch form: its setVertexLocation gives
    // one position to a list; a script that places whole rings of vertices would otherwise record one step per vertex)
    def('moveVertices', (vs, ps, project) => {
      const ids = list(vs).map(vId);
      if (!ids.length) throw new Error('请先选择顶点');
      if (!Array.isArray(ps) || ps.length !== ids.length || ps.some(p => !Array.isArray(p) || p.length !== 3 || p.some(x => !isFinite(x)))) throw new Error('需要给每个顶点一个坐标 [x,y,z]');
      model.commit('移动顶点', () => { ids.forEach((id, i) => { const v = model.st.verts[id]; v.p = project && v.a ? model.assocProject(v.a, ps[i]) : ps[i].slice(); }); });
    });
    def('setCoord', (vs, c) => {
      const ids = list(vs).map(vId), ax = [c.x, c.y, c.z];
      if (!ids.length) throw new Error('请先选择顶点');
      if (ax.every(x => x == null)) throw new Error('请至少勾选一个分量');
      model.commit('修改顶点坐标', () => { for (const id of ids) ax.forEach((x, i) => { if (x != null) model.st.verts[id].p[i] = +x; }); });
    });
    def('align', (vs, v1, v2) => { model.alignVertices(list(vs).map(vId), vId(v1), vId(v2)); });
    def('project', vs => model.projectVertices(list(vs).map(vId)));
    def('translate', (d, ents) => { model.transform(vidsOf(ents), p => V.add(p, d), '平移'); });
    // axis: 'x' | 'y' | 'z' | [dx,dy,dz]; opts.center: a point of the axis (default the origin)
    def('rotate', (axis, deg, ents, opts) => {
      const u = typeof axis === 'string' ? AX[axis.toLowerCase()] : V.norm(axis), c = (opts && opts.center) ? pointOf(opts.center) : [0, 0, 0];
      if (!u || !(V.len(u) > 0)) throw new Error('轴必须是 x / y / z 或一个方向向量');
      const a = deg * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
      // Rodrigues' rotation about the line (c, u)
      model.transform(vidsOf(ents), p => { const q = V.sub(p, c); return V.add(c, V.add(V.add(V.mul(q, cs), V.mul(V.cross(u, q), sn)), V.mul(u, V.dot(u, q) * (1 - cs)))); }, '旋转');
    });
    def('scale', (k, ents, center) => {
      if (!(k > 0)) throw new Error('比例必须大于 0');
      const c = center ? pointOf(center) : [0, 0, 0];
      model.transform(vidsOf(ents), p => V.add(c, V.mul(V.sub(p, c), k)), '缩放');
    });
    // plane through `point` (default the origin) with normal axis: 'x' | 'y' | 'z' | [nx,ny,nz]
    def('mirror', (axis, ents, point) => {
      const n = typeof axis === 'string' ? AX[axis.toLowerCase()] : V.norm(axis), c = point ? pointOf(point) : [0, 0, 0];
      if (!n || !(V.len(n) > 0)) throw new Error('法向必须是 x / y / z 或一个方向向量');
      model.transform(vidsOf(ents), p => V.sub(p, V.mul(n, 2 * V.dot(V.sub(p, c), n))), '镜像');
    });

    def('associate', (ents, target, move) => { model.associate(topoSel(ents), gRef(target), move !== false); });
    def('unassociate', ents => { model.associate(topoSel(ents), null, false); });
    def('autoAssocVertices', (tol, vs, move) => { const v = list(vs).map(vId); return model.autoAssocVertices(v.length ? v : model.boundary().verts, tol, move !== false); });
    def('autoAssocEdges', es => { const e = list(es).map(eKey); return model.autoAssocEdges(e.length ? e : model.boundary().edges); });
    def('autoAssocFaces', fs => { const f = list(fs).map(fKey); return model.autoAssocFaces(f.length ? f : model.boundary().faces); });
    def('autoAssociate', (tol, move) => {
      const r = oneStep(() => model.autoAssociateAll(tol, move !== false));
      return { vertices: r.nv, edges: r.ne, faces: r.nf };
    });

    def('setEdgeShape', (es, mode, opts) => {
      const e = list(es).map(eKey);
      if (!e.length) throw new Error('请先选择边');
      opts = opts || {};
      const from = opts.from == null ? undefined : Array.isArray(opts.from) ? opts.from.map(vId) : vId(opts.from);
      const r = model.setEdgeShape(e, mode, { parallel: !!opts.parallel, normal: opts.normal, from, depth: opts.depth });
      return { set: r.set, skipped: r.skipped.map(eName) };
    });

    def('setDefaultN', n => { model.setDefaultN(n); });
    def('setN', (es, n) => {
      const e = list(es).map(eKey);
      if (!e.length) throw new Error('请先选择边');
      model.setEdgeN(e, n);
    });
    def('setSize', (size, es) => { model.setNBySize(size, list(es).map(eKey)); });
    def('setLaw', (es, law, opts) => {
      const e = list(es).map(eKey);
      opts = opts || {};
      if (!e.length) throw new Error('请先选择边');
      if (!['uni', 'geo', 'bigeo', 'hyp', 'beta'].includes(law.type)) throw new Error('未知分布律 ' + law.type);
      if (law.type === 'beta' && !(law.beta > 1)) throw new Error('Beta 必须大于 1');
      if (law.type === 'geo' && law.s1 != null && !(law.s1 > 0)) throw new Error('首长必须大于 0');
      const from = Array.isArray(opts.from) ? opts.from : e.map(() => opts.from);
      oneStep(() => e.forEach((k, i) => model.setEdgeLaw([k], law, opts.parallel !== false, from[i] != null ? vId(from[i]) : parseKey(k)[0])));
    });
    def('reverseLaw', es => { model.reverseLaw(list(es).map(eKey)); });

    def('mesh', null, false, blocks => model.commitMeshSteps((function* () {
      return statsOf(yield* BH.generateMeshSteps(model, { blocks: list(blocks).map(bId) }));
    })()));
    def('smooth', null, false, iters => model.commitMeshSteps((function* () {
      // smooth a copy so that the snapshot of the previous step keeps its own node positions
      if (model.mesh) model.mesh = Object.assign({}, model.mesh, { X: model.mesh.X.slice() });
      return statsOf(yield* BH.smoothMeshSteps(model, Math.max(1, iters | 0)));
    })()));
    def('clearMesh', () => { model.commitMesh(() => { model.mesh = null; }); });
    def('exportBDF', null, false, function* (name, mat) {
      const text = yield* BH.exportBDFSteps(model, mat || {});
      if (host.download) host.download(name || 'blockhex.bdf', text);
      const count = re => (text.match(re) || []).length;
      return { grid: model.mesh.nn, chexa: count(/^CHEXA/gm), cpenta: count(/^CPENTA/gm), cpyram: count(/^CPYRAM/gm), cquad4: count(/^CQUAD4/gm), bytes: text.length };
    });
    def('exportVTK', name => {
      const text = BH.exportVTK(model);
      if (host.download) host.download(name || 'blockhex.vtk', text);
      return { bytes: text.length };
    });
    // opts: { scale, bc: { 组名: 边界类型 } }; the boundary zones are the groups of the block faces
    def('exportMSH', (name, opts) => {
      const m = BH.cfdMesh(model, opts || {}), text = BH.mshText(m);
      if (host.download) host.download(name || 'blockhex.msh', text);
      return Object.assign({ bytes: text.length }, m.summary);
    });
    def('exportCGNS', (name, opts) => {
      const m = BH.cfdMesh(model, opts || {}), data = BH.cgnsBytes(m);
      if (host.download) host.download(name || 'blockhex.cgns', data);
      return Object.assign({ bytes: data.length }, m.summary);
    });
    def('undo', () => { if (!model.undo()) throw new Error('没有可撤销的操作'); });
    def('redo', () => { if (!model.redo()) throw new Error('没有可重做的操作'); });

    // opts.stepping: the host draws after each command (host.tick), see BH.steppable
    bh.run = async function (code, opts) {
      const on = !!(opts && opts.stepping && host.tick);
      const fn = new AsyncFunction('bh', 'V', on ? bh.steppable(code) : code);
      stepping = on; undrawn = false;
      try { return await fn(bh, V); } finally { stepping = false; }
    };
    return bh;
  };
})(typeof window !== 'undefined' ? window : globalThis);
