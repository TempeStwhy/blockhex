(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const V = BH.V, ekey = BH.ekey, fkey = BH.fkey, parseKey = BH.parseKey;
  const model = new BH.Model();
  let occt = null;
  const sel = [];
  const show = { gs: true, gc: true, gp: true, tf: true, te: true, tv: true, en: false, ms: true };
  const filt = { tv: true, te: true, tf: true, tb: false, gp: false, gc: false, gs: false, gv: false };
  const FORDER = ['tv', 'te', 'tf', 'tb', 'gp', 'gc', 'gs', 'gv'];
  const hidden = new Set();
  const NAME = { tv: '顶点', te: '边', tf: '块面', tb: '块', gp: '几何点', gc: '几何线', gs: '几何面', gv: '几何体' };
  const PREFIX = { tv: 'N', te: 'E', tf: 'F', tb: 'B', gp: 'P', gc: 'C', gs: 'S', gv: 'V' };
  const label = s => NAME[s.type] + ' ' + PREFIX[s.type] + String(s.id).replace(/_/g, '-');
  const view = { clipAxis: -1, clip: 0.5, qthr: 1, color: 'q' };

  // ------------------------------------------------------------------ log / status
  function log(msg, err) {
    const d = document.createElement('div');
    d.textContent = msg; if (err) d.className = 'err';
    $('log').prepend(d);
    const st = $('status');
    st.className = err ? 'err' : '';
    st.textContent = (err ? '错误：' : '') + msg;
    $('stCounts').textContent = counts();
  }
  function counts() {
    const g = model.geom, st = model.st;
    let s = '几何：体 ' + g.solids.length + ' / 面 ' + g.surfaces.length + ' / 线 ' + g.curves.length + ' / 点 ' + g.points.length +
      '    拓扑：块 ' + Object.keys(st.blocks).length + ' / 顶点 ' + Object.keys(st.verts).length;
    if (model.mesh) s += '    网格：节点 ' + model.mesh.nn + ' / 六面体 ' + model.mesh.ne;
    return s;
  }
  window.addEventListener('error', e => log('脚本异常 ' + e.message + ' @' + e.lineno, true));

  // ------------------------------------------------------------------ three.js scene
  const canvas = $('cv');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio || 1);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(0.4, 0.6, 1);
  camera.add(sun); scene.add(camera);
  const cam = { target: new THREE.Vector3(0.5, 0.5, 0.5), q: new THREE.Quaternion(), zoom: 1.2, R: 2 };
  const Gr = {};
  for (const k of ['gs', 'ms', 'tf', 'gc', 'te', 'en', 'gp', 'tv', 'hl']) { Gr[k] = new THREE.Group(); scene.add(Gr[k]); }
  let dirty = true;
  const redraw = () => { dirty = true; };
  let W = 1, H = 1;

  function updateCamera() {
    const a = W / H;
    camera.left = -cam.zoom * a; camera.right = cam.zoom * a; camera.top = cam.zoom; camera.bottom = -cam.zoom;
    camera.near = cam.R * 0.001; camera.far = cam.R * 80;
    camera.quaternion.copy(cam.q);
    camera.position.copy(cam.target).add(new THREE.Vector3(0, 0, 1).applyQuaternion(cam.q).multiplyScalar(cam.R * 40));
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    drawTriad();
    redraw();
  }
  // orientation of the model axes, drawn in the corner of the view
  function drawTriad() {
    const cv = $('triad'), dpr = window.devicePixelRatio || 1, S = 96;
    if (cv.width !== S * dpr) { cv.width = S * dpr; cv.height = S * dpr; }
    const g = cv.getContext('2d'), ax = camAxes(), c = S / 2, L = 30;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, S, S);
    g.beginPath(); g.arc(c, c, 44, 0, 2 * Math.PI); g.fillStyle = 'rgba(255,255,255,.38)'; g.fill();
    g.strokeStyle = 'rgba(120,135,160,.55)'; g.lineWidth = 1; g.stroke();
    const A = [['X', '#d9480f'], ['Y', '#2b8a3e'], ['Z', '#2f6fd0']].map(([n, col], i) => ({ n, col, x: ax.right.getComponent(i), y: ax.up.getComponent(i), z: -ax.fwd.getComponent(i) }));
    g.font = 'bold 12px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineCap = 'round';
    for (const a of A.sort((p, q) => p.z - q.z)) {
      g.globalAlpha = a.z < -0.2 ? 0.55 : 1;
      g.beginPath(); g.moveTo(c, c); g.lineTo(c + a.x * L, c - a.y * L); g.strokeStyle = a.col; g.lineWidth = 2.6; g.stroke();
      g.fillStyle = a.col; g.fillText(a.n, c + a.x * (L + 9), c - a.y * (L + 9));
    }
    g.globalAlpha = 1;
    g.beginPath(); g.arc(c, c, 3, 0, 2 * Math.PI); g.fillStyle = '#3b4a63'; g.fill();
  }
  function resize() {
    const r = $('view').getBoundingClientRect();
    W = Math.max(50, r.width | 0); H = Math.max(50, r.height | 0);
    renderer.setSize(W, H, false);
    updateCamera();
  }
  function setView(name) {
    const eye = { iso: [1, -1.2, 0.8], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[name];
    if (eye) {
      const up = name === 'z' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(...eye), new THREE.Vector3(0, 0, 0), up);
      cam.q.setFromRotationMatrix(m);
    }
    if (name === 'fit' || eye) fit();
    updateCamera();
  }
  function sceneBox() {
    const b = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    const grow = p => { for (let k = 0; k < 3; k++) { if (p[k] < b[0][k]) b[0][k] = p[k]; if (p[k] > b[1][k]) b[1][k] = p[k]; } };
    if (model.geom.bbox && model.geom.solids.length) { grow(model.geom.bbox[0]); grow(model.geom.bbox[1]); }
    for (const id in model.st.verts) grow(model.st.verts[id].p);
    if (b[0][0] === Infinity) return [[0, 0, 0], [1, 1, 1]];
    return b;
  }
  function fit() {
    const b = sceneBox(), d = V.dist(b[0], b[1]) || 1;
    cam.target.set((b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, (b[0][2] + b[1][2]) / 2);
    cam.zoom = d * 0.62; cam.R = d;
  }
  function loop() { if (dirty) { dirty = false; renderer.render(scene, camera); } requestAnimationFrame(loop); }

  function clearGroup(g) {
    for (const c of g.children.slice()) {
      g.remove(c);
      if (!c.userData.shared) { c.geometry.dispose(); }
      if (c.userData.ownMat) c.material.dispose();
    }
  }
  const f32 = list => { const a = new Float32Array(list.length * 3); list.forEach((p, i) => { a[3 * i] = p[0]; a[3 * i + 1] = p[1]; a[3 * i + 2] = p[2]; }); return a; };
  const bufGeo = (pos, col) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos instanceof Float32Array ? pos : f32(pos), 3));
    if (col) g.setAttribute('color', new THREE.BufferAttribute(col instanceof Float32Array ? col : f32(col), 3));
    return g;
  };
  const rgb = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

  const M = {
    gs: new THREE.MeshLambertMaterial({ color: 0x98a4b3, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
    gc: new THREE.LineBasicMaterial({ color: 0x343a40 }),
    gp: new THREE.PointsMaterial({ color: 0x212529, size: 6, sizeAttenuation: false }),
    tf: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    te: new THREE.LineBasicMaterial({ vertexColors: true }),
    tv: new THREE.PointsMaterial({ vertexColors: true, size: 9, sizeAttenuation: false }),
    en: new THREE.PointsMaterial({ color: 0xf08c00, size: 4, sizeAttenuation: false }),
    ms: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    msLine: new THREE.LineBasicMaterial({ color: 0x1f2933 }),
    hlFace: new THREE.MeshBasicMaterial({ color: 0xffd43b, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    hlLine: new THREE.LineBasicMaterial({ color: 0xf76707, depthTest: false }),
    hlPoint: new THREE.PointsMaterial({ color: 0xf76707, size: 13, sizeAttenuation: false, depthTest: false })
  };
  const ACOL = { P: 0xe03131, C: 0x2f9e44, S: 0x1098ad, none: 0x364fc7 };

  // pick caches
  const PK = { verts: [], edges: [], faces: [], gpts: [], gcurves: [] };

  // the polylines of the block edges as they are drawn. Following an edge over its curve or surface is the expensive
  // part of drawing the blocks, so a polyline is kept as long as the end points and the association of its edge stay
  // the same; a change of the geometry drops them all
  const lineCache = new Map();
  function edgeLine(k) {
    const [a, b] = parseKey(k), sig = model.vp(a).join() + ';' + model.vp(b).join() + ';' + JSON.stringify(model.st.eA[k] || 0);
    let c = lineCache.get(k);
    // an edge with a shape also depends on its neighbours: it is only kept until the next change of the model
    const shaped = model.st.eShape && model.st.eShape[k], D = shaped ? model.derive() : null;
    if (!c || c.sig !== sig || c.D !== D) { const r = model.edgeDraw(k, 24); c = { sig, D, pl: r.pl, err: r.err }; lineCache.set(k, c); }
    return c.pl;
  }

  function rebuildGeom() {
    lineCache.clear();
    for (const k of ['gs', 'gc', 'gp']) clearGroup(Gr[k]);
    const g = model.geom;
    for (const s of g.surfaces) {
      if (s.dead) continue;
      const geo = bufGeo(new Float32Array(s.tri));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, M.gs);
      m.userData = { type: 'gs', id: s.id };
      Gr.gs.add(m);
    }
    PK.gcurves = g.curves.filter(c => !c.dead).map(c => ({ id: c.id, pl: c.pts }));
    for (const c of g.curves) if (!c.dead) Gr.gc.add(new THREE.Line(bufGeo(c.pts), M.gc));
    PK.gpts = g.points.map(p => ({ id: p.id, p: p.p }));
    if (g.points.length) Gr.gp.add(new THREE.Points(bufGeo(g.points.map(p => p.p)), M.gp));
    applyShow();
  }

  function blockVisible(bid) { return !hidden.has(bid); }

  function rebuildTopo() {
    for (const k of ['tf', 'te', 'tv', 'en']) clearGroup(Gr[k]);
    const st = model.st, D = model.derive();
    PK.verts = []; PK.edges = []; PK.faces = [];
    const fp = [], fc = [];
    for (const [k, f] of D.faces) {
      const vis = f.blocks.filter(blockVisible);
      // faces of one visible block, and 2D faces that belong to no block
      if (f.blocks.length ? vis.length !== 1 : false) continue;
      const P = f.loop.map(v => st.verts[v].p), c = rgb(st.fA[k] != null ? ACOL.S : ACOL.none);
      PK.faces.push({ key: k, P, bid: vis[0] });
      for (const i of (P.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3])) { fp.push(P[i]); fc.push(c); }
    }
    if (fp.length) Gr.tf.add(new THREE.Mesh(bufGeo(fp, fc), M.tf));
    const ep = [], ec = [], np = [], vset = new Set();
    for (const [k, e] of D.edges) {
      if (e.blocks.length && !e.blocks.some(blockVisible)) continue;
      const pl = edgeLine(k), a = st.eA[k], bad = lineCache.get(k).err, c = rgb(bad ? 0xff00ff : a ? ACOL[a.t] : ACOL.none);
      PK.edges.push({ key: k, pl });
      for (let i = 0; i + 1 < pl.length; i++) { ep.push(pl[i], pl[i + 1]); ec.push(c, c); }
      vset.add(e.a); vset.add(e.b);
      if (show.en) {
        const n = model.N(k), law = st.eLaw[k];
        // a law that cannot be satisfied on this edge shows no nodes here; meshing reports the error
        let ts = null;
        try { ts = BH.lawParams(law, n, BH.lawNeedsLength(law) && !bad ? model.edgeLength(k) : 0); } catch (err) { ts = null; }
        if (ts && law && law.from === e.b) ts = ts.map(t => 1 - t).reverse();
        if (ts && n > 1 && !bad) np.push(...model.edgePoints(e.a, e.b, ts.slice(1, n), true));
      }
    }
    if (ep.length) Gr.te.add(new THREE.LineSegments(bufGeo(ep, ec), M.te));
    if (np.length) Gr.en.add(new THREE.Points(bufGeo(np), M.en));
    for (const id in st.verts) if (st.verts[id].free) vset.add(+id);
    const vp = [], vc = [];
    for (const id of vset) {
      const v = st.verts[id];
      PK.verts.push({ id: +id, p: v.p });
      vp.push(v.p); vc.push(rgb(v.a ? ACOL[v.a.t] : ACOL.none));
    }
    if (vp.length) Gr.tv.add(new THREE.Points(bufGeo(vp, vc), M.tv));
    if (lineCache.size > 2 * D.edges.size + 500) for (const k of [...lineCache.keys()]) if (!D.edges.has(k)) lineCache.delete(k);
    applyShow();
  }

  function qcolor(q) {
    if (q <= 0) return [0.85, 0.1, 0.1];
    const c = new THREE.Color().setHSL(0.02 + 0.36 * Math.min(1, q), 0.7, 0.55);
    return [c.r, c.g, c.b];
  }
  function rebuildMesh() {
    clearGroup(Gr.ms);
    const mesh = model.mesh;
    if (!mesh) { redraw(); return; }
    const X = mesh.X, P = n => [X[3 * n], X[3 * n + 1], X[3 * n + 2]];
    let lo = 0, hi = 1;
    if (view.clipAxis >= 0) {
      lo = Infinity; hi = -Infinity;
      for (let n = 0; n < mesh.nn; n++) { const x = X[3 * n + view.clipAxis]; if (x < lo) lo = x; if (x > hi) hi = x; }
    }
    const cut = lo + (hi - lo) * view.clip;
    const keep = e => {
      if (hidden.has(mesh.hexBlock[e])) return false;
      if (view.qthr < 1 && mesh.quality[e] >= view.qthr) return false;
      if (view.clipAxis >= 0) {
        let c = 0;
        for (let i = 0; i < 8; i++) c += X[3 * mesh.hex[8 * e + i] + view.clipAxis];
        if (c / 8 > cut) return false;
      }
      return true;
    };
    const skin = BH.meshSkin(mesh, keep);
    const pos = new Float32Array(skin.length * 18), col = new Float32Array(skin.length * 18), lin = new Float32Array(skin.length * 24);
    skin.forEach((s, i) => {
      const q = s.q.map(P);
      let c;
      if (s.e < 0) c = [0.72, 0.8, 0.9];
      else if (view.color === 'q') c = qcolor(mesh.quality[s.e]);
      else if (view.color === 'b') { const t = new THREE.Color().setHSL((mesh.hexBlock[s.e] * 0.618034) % 1, 0.55, 0.62); c = [t.r, t.g, t.b]; }
      else c = [0.72, 0.8, 0.9];
      [0, 1, 2, 0, 2, 3].forEach((v, j) => { pos.set(q[v], i * 18 + j * 3); col.set(c, i * 18 + j * 3); });
      for (let j = 0; j < 4; j++) { lin.set(q[j], i * 24 + j * 6); lin.set(q[(j + 1) % 4], i * 24 + j * 6 + 3); }
    });
    const geo = bufGeo(pos, col);
    geo.computeVertexNormals();
    Gr.ms.add(new THREE.Mesh(geo, M.ms));
    Gr.ms.add(new THREE.LineSegments(bufGeo(lin), M.msLine));
    applyShow();
  }

  function applyShow() {
    for (const k in show) if (Gr[k]) Gr[k].visible = show[k];
    if (play.idx >= 0 && play.steps[play.idx] && play.steps[play.idx].nsol === 0) for (const k of ['gs', 'gc', 'gp']) Gr[k].visible = false;
    redraw();
  }

  function rebuildHighlight() {
    clearGroup(Gr.hl);
    const st = model.st, D = model.derive(), pts = [], tris = [];
    const quad = P => { for (const i of (P.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3])) tris.push(P[i]); };
    for (const s of sel) {
      if (s.type === 'tv' && st.verts[s.id]) pts.push(st.verts[s.id].p);
      else if (s.type === 'gp') pts.push(model.geom.points[s.id].p);
      else if (s.type === 'te' && D.edges.has(s.id)) Gr.hl.add(new THREE.Line(bufGeo(edgeLine(s.id)), M.hlLine));
      else if (s.type === 'gc') Gr.hl.add(new THREE.Line(bufGeo(model.geom.curves[s.id].pts), M.hlLine));
      else if (s.type === 'tf' && D.faces.has(s.id)) quad(D.faces.get(s.id).loop.map(v => st.verts[v].p));
      else if (s.type === 'tb' && st.blocks[s.id]) for (const f of BH.FACES) quad(f.map(i => st.verts[st.blocks[s.id].v[i]].p));
      else if (s.type === 'gs' || s.type === 'gv') {
        const ids = s.type === 'gs' ? [s.id] : model.geom.solids[s.id].surfs;
        for (const c of Gr.gs.children) if (ids.includes(c.userData.id)) { const m = new THREE.Mesh(c.geometry, M.hlFace); m.userData.shared = true; Gr.hl.add(m); }
      }
    }
    if (play.active && play.diff) {
      for (const pl of play.diff.lines) Gr.hl.add(new THREE.Line(bufGeo(pl), M.hlLine));
      for (const p of play.diff.pts) pts.push(p);
      for (const q of play.diff.quads) quad(q);
    }
    if (tris.length) Gr.hl.add(new THREE.Mesh(bufGeo(tris), M.hlFace));
    if (pts.length) Gr.hl.add(new THREE.Points(bufGeo(pts), M.hlPoint));
    redraw();
  }

  // ------------------------------------------------------------------ picking
  const _v = new THREE.Vector3();
  function toScreen(p) {
    _v.set(p[0], p[1], p[2]).project(camera);
    return [(_v.x + 1) / 2 * W, (1 - _v.y) / 2 * H, _v.z];
  }
  function camAxes() {
    return {
      right: new THREE.Vector3(1, 0, 0).applyQuaternion(cam.q), up: new THREE.Vector3(0, 1, 0).applyQuaternion(cam.q),
      fwd: new THREE.Vector3(0, 0, -1).applyQuaternion(cam.q)
    };
  }
  function rayAt(mx, my) {
    const ax = camAxes(), nx = mx / W * 2 - 1, ny = 1 - my / H * 2;
    const o = camera.position.clone().addScaledVector(ax.right, nx * cam.zoom * W / H).addScaledVector(ax.up, ny * cam.zoom);
    return { o: [o.x, o.y, o.z], d: [ax.fwd.x, ax.fwd.y, ax.fwd.z], o3: o, d3: ax.fwd };
  }
  function rayTri(o, d, a, b, c) {
    const e1 = V.sub(b, a), e2 = V.sub(c, a), p = V.cross(d, e2), det = V.dot(e1, p);
    if (Math.abs(det) < 1e-300) return null;
    const t = V.sub(o, a), u = V.dot(t, p) / det;
    if (u < 0 || u > 1) return null;
    const q = V.cross(t, e1), v = V.dot(d, q) / det;
    if (v < 0 || u + v > 1) return null;
    const w = V.dot(e2, q) / det;
    return w > 0 ? w : null;
  }
  function segDist(mx, my, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((mx - a[0]) * dx + (my - a[1]) * dy) / l2)) : 0;
    return { d: Math.hypot(mx - a[0] - t * dx, my - a[1] - t * dy), t };
  }
  function pickPoint(list, mx, my, tol) {
    let best = null, bd = tol;
    for (const it of list) { const s = toScreen(it.p), d = Math.hypot(s[0] - mx, s[1] - my); if (d < bd) { bd = d; best = it; } }
    return best;
  }
  function pickLine(list, mx, my, tol) {
    let best = null, bd = tol, bt = 0;
    for (const it of list) {
      const sp = it.pl.map(toScreen), n = sp.length - 1;
      for (let i = 0; i < n; i++) {
        const r = segDist(mx, my, sp[i], sp[i + 1]);
        if (r.d < bd) { bd = r.d; best = it; bt = (i + r.t) / n; }
      }
    }
    return best ? { it: best, t: bt } : null;
  }
  const raycaster = new THREE.Raycaster();
  function pick(mx, my) {
    if (filt.tv && show.tv) { const r = pickPoint(PK.verts, mx, my, 10); if (r) return { type: 'tv', id: r.id }; }
    if (filt.gp && show.gp) { const r = pickPoint(PK.gpts, mx, my, 10); if (r) return { type: 'gp', id: r.id }; }
    if (filt.te && show.te) { const r = pickLine(PK.edges, mx, my, 7); if (r) return { type: 'te', id: r.it.key, t: r.t }; }
    if (filt.gc && show.gc) { const r = pickLine(PK.gcurves, mx, my, 7); if (r) return { type: 'gc', id: r.it.id }; }
    const ray = rayAt(mx, my);
    let best = null, bd = Infinity;
    if ((filt.tf || filt.tb) && show.tf) {
      for (const f of PK.faces) {
        const t = rayTri(ray.o, ray.d, f.P[0], f.P[1], f.P[2]) || (f.P.length > 3 ? rayTri(ray.o, ray.d, f.P[0], f.P[2], f.P[3]) : null);
        if (t != null && t < bd && (filt.tf || f.bid != null)) { bd = t; best = filt.tf ? { type: 'tf', id: f.key } : { type: 'tb', id: f.bid }; }
      }
    }
    if ((filt.gs || filt.gv) && show.gs) {
      raycaster.set(ray.o3, ray.d3);
      raycaster.near = 0; raycaster.far = Infinity;
      const hits = raycaster.intersectObjects(Gr.gs.children, false);
      if (hits.length && hits[0].distance < bd - 1e-9 * cam.R) {
        const sid = hits[0].object.userData.id;
        best = filt.gs ? { type: 'gs', id: sid } : { type: 'gv', id: model.geom.surfaces[sid].solid };
      }
    }
    return best;
  }

  function toggleSel(item) {
    const i = sel.findIndex(s => s.type === item.type && s.id === item.id);
    if (i >= 0) sel.splice(i, 1); else sel.push(item);
    if (item.type === 'te' && i < 0) $('inSplitT').value = (+item.t).toFixed(3);
    refreshSel();
  }
  function clearSel() { sel.length = 0; refreshSel(); }
  const ids = type => sel.filter(s => s.type === type).map(s => s.id);

  // ------------------------------------------------------------------ right panel
  const fmt = x => (Math.abs(x) < 1e-12 ? 0 : x).toPrecision(6).replace(/\.?0+$/, '').replace(/\.?0+e/, 'e');
  const pstr = p => '(' + p.map(fmt).join(', ') + ')';
  const assocStr = a => !a ? '无' : ({ P: '几何点 P', C: '几何线 C', S: '几何面 S' }[a.t] + a.id);
  const LAWNAME = { uni: '均匀', geo: '等比', bigeo: '双向等比', hyp: '双曲', beta: 'Beta' };
  const FITNAME = { plane: '平面', cyl: '圆柱面', sphere: '球面', mesh: '自由曲面(三角面投影)', exact: '自由曲面(原始几何投影)' };
  const fitName = s => FITNAME[s.fit.type === 'mesh' && BH.exactKernel && (s.occ != null || (s.partRef && s.partRef.some(x => x.occ != null))) ? 'exact' : s.fit.type];

  function infoText() {
    if (!sel.length) return '未选择';
    const st = model.st, g = model.geom, D = model.derive();
    const pointOf = s => s.type === 'tv' ? st.verts[s.id].p : s.type === 'gp' ? g.points[s.id].p : null;
    if (sel.length === 2 && pointOf(sel[0]) && pointOf(sel[1])) {
      const a = pointOf(sel[0]), b = pointOf(sel[1]);
      return '距离 ' + fmt(V.dist(a, b)) + '\nΔ ' + pstr(V.sub(b, a));
    }
    const s = sel[sel.length - 1], L = [label(s)];
    if (s.type === 'tv') { const v = st.verts[s.id]; L.push('坐标 ' + pstr(v.p), '关联 ' + assocStr(v.a)); }
    else if (s.type === 'te') {
      const e = D.edges.get(s.id), law = st.eLaw[s.id];
      const sh = st.eShape && st.eShape[s.id], shErr = sh ? model.edgeDraw(s.id, 8).err : null;
      L.push(shErr ? '长度 算不出来' : '长度 ' + fmt(model.edgeLength(s.id)), '段数 ' + model.N(s.id) + '（同层 ' + D.classes.get(e.cls).length + ' 条边）',
        '分布 ' + (law ? LAWNAME[law.type] + '，起点 N' + law.from : '均匀'), '关联 ' + assocStr(st.eA[s.id]), '形状 ' + (sh ? BH.EDGE_SHAPES[sh] + (sh === 'ortho' ? '（从 N' + st.eOrt[s.id].from + ' 出发，正交段 ' + st.eOrt[s.id].depth + '）' : st.eA[s.id] ? '' : '（跟随对边）') : st.eA[s.id] && st.eA[s.id].t === 'S' ? '弦投影（默认）' : '—') + (shErr ? '\n⚠ ' + shErr : ''), '所属块 ' + e.blocks.map(b => 'B' + b).join(' '));
    } else if (s.type === 'tf') {
      const f = D.faces.get(s.id);
      L.push('关联 ' + (st.fA[s.id] != null ? '几何面 S' + st.fA[s.id] : '无'), '所属块 ' + f.blocks.map(b => 'B' + b).join(' '), !f.blocks.length ? '二维面（不属于任何块）' : f.blocks.length === 1 ? '外表面' : '内部面');
      const fg = model.entityGroups('f', s.id);
      if (fg.length) L.push('分组 ' + fg.join(', '));
    } else if (s.type === 'tb') {
      const b = st.blocks[s.id];
      const nd = new Set(b.v).size;
      L.push('分组 ' + (model.blockGroups(s.id).join(', ') || '(无)'), '段数 ' + model.blockN(s.id).join(' × ') + (b.r ? '（反细化 ' + b.r.join('×') + '）' : ''), '顶点 ' + b.v.map(v => 'N' + v).join(' '),
        nd === 8 ? (model.isComposite(s.id) ? '含复合边 / 复合面（相邻块被单独切过）' : '六面体块') : nd === 6 ? '退化块：三棱柱' : '退化块：四棱锥');
    } else if (s.type === 'gp') L.push('坐标 ' + pstr(g.points[s.id].p));
    else if (s.type === 'gc') { const c = g.curves[s.id]; L.push('类型 ' + ({ line: '直线', circle: '圆/圆弧 r=' + (c.prm ? fmt(c.prm.r) : ''), poly: '一般曲线' }[c.type]) + (c.closed ? '（闭合）' : ''), '长度 ' + fmt(c.length), '相邻面 ' + c.surfs.map(x => 'S' + x).join(' ')); }
    else if (s.type === 'gs') { const f = g.surfaces[s.id].fit; L.push('类型 ' + fitName(g.surfaces[s.id]) + (f.r ? ' r=' + fmt(f.r) : ''), '三角形 ' + g.surfaces[s.id].tri.length / 9); }
    else if (s.type === 'gv') { const so = g.solids[s.id]; L.push('文件 ' + so.file, '面 ' + so.surfs.length + ' / 线 ' + so.curves.length + ' / 点 ' + so.points.length, '范围 ' + pstr(so.bbox[0]) + ' ~ ' + pstr(so.bbox[1])); }
    return L.join('\n');
  }

  function refreshSel() {
    const D = model.derive(), st = model.st;
    for (let i = sel.length - 1; i >= 0; i--) {
      const s = sel[i];
      const ok = s.type === 'tv' ? !!st.verts[s.id] : s.type === 'te' ? D.edges.has(s.id) : s.type === 'tf' ? D.faces.has(s.id) : s.type === 'tb' ? !!st.blocks[s.id] :
        s.type === 'gp' ? !!model.geom.points[s.id] : s.type === 'gc' ? !!model.geom.curves[s.id] : s.type === 'gs' ? !!model.geom.surfaces[s.id] : !!model.geom.solids[s.id];
      if (!ok) sel.splice(i, 1);
    }
    $('selCount').textContent = sel.length ? '(' + sel.length + ')' : '';
    const box = $('selList'); box.textContent = '';
    sel.forEach(s => {
      const d = document.createElement('div');
      d.innerHTML = '<span></span><span>×</span>'; d.firstChild.textContent = label(s);
      d.onclick = () => toggleSel(s);
      box.appendChild(d);
    });
    $('info').textContent = infoText();
    if (sel.length && sel[sel.length - 1].type === 'tv' && st.verts[sel[sel.length - 1].id]) {
      const p = st.verts[sel[sel.length - 1].id].p;
      $('inVX').value = fmt(p[0]); $('inVY').value = fmt(p[1]); $('inVZ').value = fmt(p[2]);
    }
    if (sel.length && sel[sel.length - 1].type === 'te' && D.edges.has(sel[sel.length - 1].id)) $('inEdgeN').value = model.N(sel[sel.length - 1].id);
    const bl = $('blockList'); bl.textContent = '';
    for (const id in st.blocks) {
      const b = st.blocks[id], d = document.createElement('div');
      const n = model.blockN(+id).join('×');
      d.innerHTML = '<span></span><span></span>';
      d.firstChild.textContent = 'B' + id + (b.g ? ' [' + model.blockGroups(+id).join(',') + ']' : ''); d.lastChild.textContent = n + (hidden.has(+id) ? ' 隐藏' : '');
      if (sel.some(s => s.type === 'tb' && s.id === +id)) d.className = 'sel';
      if (hidden.has(+id)) d.className += ' hid';
      d.onclick = () => toggleSel({ type: 'tb', id: +id });
      bl.appendChild(d);
    }
    refreshTree();
    rebuildHighlight();
  }

  // counts and groups of the model manager on the left
  function refreshTree() {
    const g = model.geom, st = model.st, D = model.derive(), set = (id, v) => { $(id).textContent = v; };
    set('tnSolid', g.solids.length); set('tnSurf', g.surfaces.filter(s => !s.dead).length); set('tnCurve', g.curves.filter(c => !c.dead).length); set('tnPoint', g.points.length);
    set('tnBlock', Object.keys(st.blocks).length); set('tnFace', D.faces.size); set('tnEdge', D.edges.size); set('tnVert', Object.keys(st.verts).length);
    set('tnHex', model.mesh ? model.mesh.ne : 0); set('tnNode', model.mesh ? model.mesh.nn : 0);
    const groups = new Map(), get = n => { if (!groups.has(n)) groups.set(n, { tb: [], tv: [], te: [], tf: [] }); return groups.get(n); };
    for (const id in st.blocks) for (const n of model.blockGroups(+id)) get(n).tb.push(+id);
    for (const n in st.grp || {}) { const q = st.grp[n], t = get(n); t.tv.push(...q.v); t.te.push(...q.e); t.tf.push(...q.f); }
    set('tnGroup', groups.size);
    const gl = $('groupList'); gl.textContent = '';
    for (const n of [...groups.keys()].sort()) {
      const t = groups.get(n), d = document.createElement('div');
      d.innerHTML = '<span></span><span></span>';
      d.firstChild.textContent = n;
      d.lastChild.textContent = [['tb', '块'], ['tf', '面'], ['te', '边'], ['tv', '点']].filter(([k]) => t[k].length).map(([k, s]) => s + ' ' + t[k].length).join(' ');
      d.title = '点击选中该组的实体';
      d.onclick = () => { sel.length = 0; for (const k of ['tb', 'tf', 'te', 'tv']) for (const id of t[k]) sel.push({ type: k, id }); refreshSel(); };
      gl.appendChild(d);
    }
    $('docName').textContent = model.sources.map(s => s.name).join('    ');
  }

  // distance of the boundary nodes to the geometry, measured once per mesh (a smoothed or regenerated mesh is a new object)
  const devCache = new WeakMap();
  function deviationText(mesh) {
    if (!devCache.has(mesh)) {
      let t;
      try {
        const d = api.surfaceDeviation();
        t = d.nodes ? '到几何面最大距离 ' + (d.max < 1e-12 ? '0' : d.max.toExponential(2)) + '\n  ' + d.nodes + ' 个边界节点，' + (d.exact ? '按原始几何' : '自由曲面按三角网格')
          : '到几何面最大距离 —（边界面未关联几何面）';
      } catch (e) { t = '到几何面最大距离 —（' + e.message + '）'; }
      devCache.set(mesh, t);
    }
    return devCache.get(mesh);
  }

  function refreshQuality() {
    const mesh = model.mesh, box = $('qualHist');
    box.textContent = '';
    if (!mesh) { $('qualText').textContent = '尚未生成网格'; return; }
    $('qualText').textContent = '节点 ' + mesh.nn + '   六面体 ' + mesh.ne + '\n最小 ' + mesh.qmin.toFixed(4) + '   平均 ' + mesh.qavg.toFixed(4) + '\n负体积单元 ' + mesh.nneg + '\n' + deviationText(mesh);
    const h = BH.qualityHistogram(mesh, 10), mx = Math.max(1, h.neg, ...h.bins);
    const bar = (n, cls, tip) => { const d = document.createElement('div'); d.style.height = Math.max(1, 60 * n / mx) + 'px'; d.className = cls; d.title = tip + '：' + n; box.appendChild(d); };
    bar(h.neg, 'neg', '≤0');
    h.bins.forEach((n, i) => bar(n, '', (i / 10).toFixed(1) + '–' + ((i + 1) / 10).toFixed(1)));
  }

  function refreshAll() {
    for (const b of [...hidden]) if (!model.st.blocks[b]) hidden.delete(b);
    rebuildTopo(); rebuildMesh(); refreshSel(); refreshQuality();
    $('inDefN').value = model.st.defN;
  }

  // ------------------------------------------------------------------ step playback
  // one snapshot per recorded command; viewing a step loads its snapshot, the last step is the live model
  const play = { steps: [], idx: -1, active: false, diff: null, timer: null };
  const STEPNAME = {
    reset: '清空', clearGeometry: '清空几何', importStep: '导入几何', joinSurfaces: '合并几何面', joinCurves: '合并几何线', blockOnSolid: '在几何体上建块', block: '按范围建块', blockFromVertices: '由 8 个顶点建块',
    extrude: '拉伸面生成块', split: '沿边切分', splitAt: '沿边切分', ogrid: 'O 型切分', deleteBlocks: '删除块', mergeVertices: '合并顶点', glue: '粘合重合顶点',
    setGroup: '设置分组', moveVertex: '移动顶点', moveVertices: '移动一组顶点', setCoord: '修改顶点坐标', align: '对齐顶点', project: '顶点投影到几何', translate: '平移', rotate: '旋转',
    scale: '缩放', mirror: '镜像', associate: '关联几何', unassociate: '取消关联', autoAssocVertices: '顶点自动关联', autoAssocEdges: '边自动关联',
    autoAssocFaces: '面自动关联', autoAssociate: '一键自动关联', setEdgeShape: '设置边形状', setDefaultN: '默认段数', setN: '设置段数', setSize: '按尺寸设段数', setLaw: '设置分布律',
    reverseLaw: '分布反向', fuseEdges: '合并边', fuseFaces: '合并面', insertHole: '插入孔', copyBlocks: '复制块', extractBlocks: '提取块', addToGroup: '加入分组',
    removeFromGroup: '移出分组', alignOnSurface: '对齐到几何面', splitEdgeOnly: '只切边', extendSplit: '延伸切分', fuseBlocks: '合并两个块', joinEdges: '接合边', unrefine: '反细化块',
    vertex: '创建顶点', edge: '创建边', face: '创建二维面', ogridFaces: '面 O 型切分', revolve: '旋转生成块', deleteEntities: '删除拓扑实体', mesh: '生成网格', smooth: '光顺', clearMesh: '清除网格', exportBDF: '导出 BDF', exportVTK: '导出 VTK', exportMSH: '导出 Fluent MSH', exportCGNS: '导出 CGNS', undo: '撤销', redo: '重做', session: '打开会话'
  };
  const CREATES = new Set(['blockOnSolid', 'block', 'blockFromVertices', 'extrude', 'copyBlocks', 'extractBlocks', 'revolve']);
  const viewingPast = () => play.steps.length > 0 && play.idx < play.steps.length - 1;
  function pushStep(line, name) {
    if (name === 'reset') play.steps.length = 0;
    play.steps.push({ line, name, st: JSON.stringify(model.st), mesh: model.mesh, nsol: model.geom.solids.length, nb: Object.keys(model.st.blocks).length });
    play.idx = play.steps.length - 1; play.active = false; play.diff = null;
    updatePlayBar(true);
  }
  function stepDiff(i) {
    const d = { lines: [], pts: [], quads: [] }, s = play.steps[i];
    const prev = i > 0 ? JSON.parse(play.steps[i - 1].st) : { verts: {}, blocks: {}, eA: {}, fA: {} };
    const st = model.st, D = model.derive(), pe = new Set();
    for (const id in prev.blocks) { const v = prev.blocks[id].v; for (const dir of BH.DIRS) for (const [a, b] of dir) pe.add(ekey(v[a], v[b])); }
    const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
    // a split only shows the new cut loop, not the halves of the edges it cut
    const cutOnly = s.name === 'split' || s.name === 'splitAt' || s.name === 'extendSplit';
    for (const k of D.edges.keys()) {
      const isNew = !pe.has(k);
      if (isNew && cutOnly && parseKey(k).some(v => prev.verts[v])) continue;
      if (isNew || !same(prev.eA[k], st.eA[k])) d.lines.push(edgeLine(k));
    }
    for (const id in st.verts) { const a = st.verts[id], b = prev.verts[id]; if (!b || V.dist(a.p, b.p) > 1e-12 || !same(a.a, b.a)) d.pts.push(a.p); }
    for (const [k, f] of D.faces) if (st.fA[k] != null && prev.fA[k] !== st.fA[k]) d.quads.push(f.loop.map(v => st.verts[v].p));
    if (CREATES.has(s.name)) for (const id in st.blocks) if (!prev.blocks[id]) for (const f of BH.FACES) d.quads.push(f.map(q => st.verts[st.blocks[id].v[q]].p));
    return d;
  }
  function showStep(i) {
    if (!play.steps.length) return;
    i = Math.max(0, Math.min(play.steps.length - 1, i | 0));
    const s = play.steps[i];
    play.idx = i; play.active = true;
    model.st = JSON.parse(s.st); model._d = null; model.mesh = s.mesh;
    sel.length = 0;
    play.diff = stepDiff(i);
    refreshAll(); updatePlayBar(false);
  }
  function stopPlay() { if (play.timer) { clearInterval(play.timer); play.timer = null; $('pbPlay').textContent = '播放'; } }
  function togglePlay() {
    if (play.timer) { stopPlay(); return; }
    if (!play.steps.length) return;
    if (!viewingPast()) showStep(0);
    $('pbPlay').textContent = '暂停';
    play.timer = setInterval(() => { if (viewingPast()) showStep(play.idx + 1); if (!viewingPast()) stopPlay(); }, +$('pbSpeed').value);
  }
  function continueFromStep() {
    if (!viewingPast()) return;
    stopPlay();
    play.steps.length = play.idx + 1;
    api.setRecorded(play.steps.map(s => s.line));
    model.undoStack = []; model.redoStack = [];
    play.active = false; play.diff = null;
    refreshAll(); updatePlayBar(true);
    log('已从第 ' + (play.idx + 1) + ' 步继续，后面的步骤和撤销记录已丢弃');
  }
  function updatePlayBar(rebuildList) {
    const n = play.steps.length, bar = $('playbar');
    bar.hidden = n === 0;
    if (!n) return;
    const sl = $('pbList');
    if (rebuildList || sl.options.length !== n) {
      sl.textContent = '';
      play.steps.forEach((s, k) => { const o = document.createElement('option'); o.value = k; o.textContent = (k + 1) + '. ' + (STEPNAME[s.name] || s.name); sl.appendChild(o); });
    }
    const i = play.idx, s = play.steps[i], nb0 = i > 0 ? play.steps[i - 1].nb : 0;
    sl.value = i;
    $('pbSlider').max = n - 1; $('pbSlider').value = i;
    $('pbInfo').textContent = '第 ' + (i + 1) + ' / ' + n + ' 步　' + (STEPNAME[s.name] || s.name) + (s.nb !== nb0 ? '　块 ' + nb0 + ' → ' + s.nb : '　块 ' + s.nb) + (s.mesh ? '　六面体 ' + s.mesh.ne : '');
    $('pbLine').textContent = s.line;
    $('pbCont').disabled = !viewingPast();
    bar.classList.toggle('past', viewingPast());
  }
  function playbackGuard() {
    if (scriptBusy) { log((busyWhat || '脚本正在运行') + '，等它结束后再操作', true); return true; }
    if (!viewingPast()) return false;
    log('正在查看第 ' + (play.idx + 1) + ' 步的回放：先点“末步”回到最新状态，或点“从此步继续”', true);
    return true;
  }

  // ------------------------------------------------------------------ operations
  function num(id, name) {
    const v = parseFloat($(id).value);
    if (!isFinite(v)) throw new Error((name || id) + ' 输入无效');
    return v;
  }
  // fn may return a promise: a long operation that runs in slices (api.$mesh …). The interface is locked until it
  // is done, the view can still be turned; run then returns a promise as well.
  function run(name, fn) {
    if (playbackGuard()) return false;
    const good = r => { refreshAll(); log(name + (typeof r === 'string' ? '：' + r : ' 完成')); return true; };
    const bad = e => { refreshAll(); log(name + '：' + e.message, true); return false; };
    let r;
    try { r = fn(); } catch (e) { return bad(e); }
    if (!r || typeof r.then !== 'function') return good(r);
    setBusy(true, '正在' + name);
    return r.then(v => measureDeviation().then(() => v)).then(v => { setBusy(false); return good(v); }, e => { setBusy(false); return bad(e); });
  }
  const after = (r, f) => (r && typeof r.then === 'function' ? r.then(f) : f(r));
  // an export that is written in one go: with a big mesh, say what is going on before it starts
  const announced = f => (model.mesh && model.mesh.ne > BH.LONG.bdf ? breathe().then(f) : f());
  function geomTarget() {
    const g = sel.filter(s => s.type === 'gp' || s.type === 'gc' || s.type === 'gs');
    if (g.length !== 1) throw new Error('请选择且只选择 1 个几何点 / 线 / 面作为目标（当前 ' + g.length + ' 个）');
    return nameOf(g[0]);
  }
  function diag() { const b = sceneBox(); return V.dist(b[0], b[1]) || 1; }
  const nameOf = s => PREFIX[s.type] + String(s.id).replace(/_/g, '-');
  const N = type => sel.filter(s => s.type === type).map(nameOf);
  const blocksOrVerts = () => { const b = N('tb'); return b.length ? b : N('tv'); };
  const undef = a => a.length ? a : undefined;
  const topoNames = () => sel.filter(s => s.type[0] === 't').map(nameOf);
  const vec3 = (id, name) => { const v = $(id).value.split(/[\s,;]+/).filter(Boolean).map(Number); if (v.length !== 3 || v.some(x => !isFinite(x))) throw new Error(name + ' 需要 3 个数'); return v; };
  // "only the selected blocks / 2D faces" option of the split commands
  const splitOnly = () => { if (!$('ckSplitOnly').checked) return undefined; const o = N('tb').concat(sel.filter(s => s.type === 'tf' && model.derive().faces.get(s.id) && !model.derive().faces.get(s.id).blocks.length).map(nameOf)); if (!o.length) throw new Error('勾选了“只切所选”，请同时选中要切的块或二维面'); return { only: o }; };

  // every UI operation goes through the script API so that it is recorded as one script line
  const fileCache = {};
  const scriptOut = [];
  const api = BH.createScriptAPI(model, {
    async loadGeometry(name, opts) {
      const ex = window.BH_TEST_STEP || {};
      const u8 = fileCache[name] || (ex[name] ? b64ToBytes(ex[name]) : null);
      if (!u8) throw new Error('找不到几何文件 ' + name + '：浏览器里的脚本不能按路径读盘，请先用“导入几何”选一次这个文件，再运行脚本');
      // the geometry kernel reads the file in one go: say so before it starts
      const own = !scriptBusy;
      if (own) setBusy(true, '正在导入几何');
      longOp = { name: 'importStep', p: { total: 0, note: name } }; showProgress();
      try { await breathe(); await importBytes(name, u8, false, opts.deflection); }
      finally { longOp = null; if (own) setBusy(false); else showProgress(); }
    },
    download: (name, text) => download(name, text),
    print(text) { scriptOut.push(text); $('scriptOut').textContent = scriptOut.join('\n'); },
    reset() { sel.length = 0; hidden.clear(); rebuildGeom(); },
    geometryChanged() { for (let i = sel.length - 1; i >= 0; i--) if (sel[i].type === 'gs' || sel[i].type === 'gc') sel.splice(i, 1); rebuildGeom(); },
    step(line, name) { pushStep(line, name); if (scriptBusy) live.n++; },
    tick: () => scriptTick(),
    progress(name, p) { longOp = p ? { name, p } : null; showProgress(); },
    breathe: () => breathe(),
    changed() { const t = $('scriptRec'); t.value = api.recorded.join('\n'); t.scrollTop = t.scrollHeight; }
  });

  const OPS = {
    opBlockOnSolid: () => run('在几何体上建块', () => {
      const vs = N('gv'), mode = $('selSolidMode').value;
      const opts = mode === 'box' ? undefined : mode === 'ogrid' ? { mode, ratio: num('inOgK', '比例'), n: num('inOgN', '层数') } : { mode };
      if (vs.length) vs.forEach(v => api.blockOnSolid(v, opts)); else api.blockOnSolid(undefined, opts);
    }),
    opBlockBox: () => run('按范围建块', () => {
      api.block([num('bx0'), num('by0'), num('bz0')], [num('bx1'), num('by1'), num('bz1')]);
      if (Object.keys(model.st.blocks).length === 1) { fit(); updateCamera(); }
    }),
    opBlock8: () => run('由 8 个顶点建块', () => { api.blockFromVertices(N('tv')); }),
    opExtrude: () => run('拉伸面', () => {
      const fs = N('tf');
      if (!fs.length) throw new Error('请先选择外表面的块面');
      const d = num('inExtD', '距离'), n = num('inExtN', '层数');
      fs.forEach(f => api.extrude(f, d, n));
    }),
    opSplit: () => run('切分', () => {
      const es = N('te');
      if (es.length !== 1) throw new Error('请选择 1 条边');
      const r = api.split(es[0], num('inSplitT', '比例'), undefined, splitOnly());
      return '新增 ' + (r.blocks.length + r.faces.length) + ' 个';
    }),
    opOgrid: () => run('O 型切分', () => {
      const r = api.ogrid(N('tb'), N('tf'), num('inOgK', '比例'), num('inOgN', '层数'), $('ckOgProp').checked ? { propagate: true } : undefined);
      return '新增 ' + r.ring.length + ' 个环绕块，中心块 ' + r.inner.join(' ');
    }),
    opDelete: () => run('删除', () => {
      const e = topoNames();
      if (e.every(x => x[0] === 'B') && !$('ckKeepLower').checked) api.deleteBlocks(e); else api.deleteEntities(e, { keepLower: $('ckKeepLower').checked });
    }),
    opMerge2: () => run('合并顶点', () => {
      const v = N('tv');
      if (v.length < 2) throw new Error('请选择至少 2 个顶点（其余并入第一个）');
      api.mergeVertices(v[0], v.length === 2 ? v[1] : v.slice(1), $('ckMid').checked || undefined);
    }),
    opGlue: () => run('粘合重合顶点', () => '合并 ' + api.glue(num('inGlueTol', '容差'), undef(N('tv'))) + ' 对'),
    opGroup: () => run('设置分组', () => { api.setGroup(topoNames(), $('inGroup').value.trim()); }),
    opHide: () => { ids('tb').forEach(b => hidden.add(b)); sel.length = 0; refreshAll(); },
    opShowAll: () => { hidden.clear(); refreshAll(); },

    opSetCoord: () => run('修改坐标', () => {
      const c = {};
      [['ckX', 'inVX', 'x'], ['ckY', 'inVY', 'y'], ['ckZ', 'inVZ', 'z']].forEach(([ck, inp, k]) => { if ($(ck).checked) c[k] = num(inp); });
      api.setCoord(N('tv'), c);
    }),
    opAlign: () => run('对齐顶点', () => {
      const v = N('tv');
      if (v.length < 3) throw new Error('请选择至少 3 个顶点（前两个为基准）');
      api.align(v.slice(2), v[0], v[1]);
    }),
    opProject: () => run('投影顶点', () => '移动 ' + api.project(undef(N('tv'))) + ' 个顶点'),
    opTranslate: () => run('平移', () => { api.translate([num('inTx'), num('inTy'), num('inTz')], undef(blocksOrVerts())); }),
    opRotate: () => run('旋转', () => {
      const i = $('inRotAxis').selectedIndex, c = vec3('inCenter', '中心');
      api.rotate(i < 3 ? 'xyz'[i] : vec3('inRotDir', '方向'), num('inRotAng', '角度'), undef(blocksOrVerts()), c.some(x => x) ? { center: c } : undefined);
    }),
    opScale: () => run('缩放', () => { const c = vec3('inCenter', '中心'); api.scale(num('inScale', '比例'), undef(blocksOrVerts()), c.some(x => x) ? c : undefined); }),
    opMirror: () => run('镜像', () => {
      const i = +$('inMirror').value, c = vec3('inCenter', '中心');
      api.mirror(i < 3 ? 'xyz'[i] : vec3('inRotDir', '方向'), undef(blocksOrVerts()), c.some(x => x) ? c : undefined);
    }),

    // ---- block editing ----
    opCopy: () => run('复制块', () => {
      const off = [num('inCpX'), num('inCpY'), num('inCpZ')];
      return '新块 ' + api.copyBlocks(N('tb'), $('inGroup').value.trim() || undefined, off.some(x => x) ? off : undefined).join(' ');
    }),
    opExtract: () => run('提取块', () => '新块 ' + api.extractBlocks(N('tb'), $('inGroup').value.trim()).join(' ')),
    opSplitAt: () => run('按位置切分', () => {
      const es = N('te'), ref = sel.filter(s => s.type !== 'te' && s.type !== 'tb' && s.type !== 'tf');
      if (es.length !== 1 || ref.length !== 1) throw new Error('请选择 1 条边，再选 1 个顶点或几何点 / 线 / 面（取其中心）作为切分位置');
      const r = api.splitAt(es[0], nameOf(ref[0]), splitOnly());
      return '新增 ' + (r.blocks.length + r.faces.length) + ' 个';
    }),
    opSplitEdgeOnly: () => run('只切边', () => {
      const es = N('te');
      if (es.length !== 1) throw new Error('请选择 1 条边');
      return '新顶点 ' + api.splitEdgeOnly(es[0], num('inSplitT', '比例')).join(' ');
    }),
    opExtend: () => run('延伸切分', () => {
      const ent = N('tb').concat(N('tf')), v = N('tv');
      if (ent.length !== 1 || v.length !== 1) throw new Error('请选择 1 个块（或二维面）和 1 个落在它边上的顶点');
      const r = api.extendSplit(ent[0], v[0]);
      return '新增 ' + (r.blocks.length + r.faces.length) + ' 个';
    }),
    opUnrefine: () => run('反细化', () => {
      const b = N('tb'), e = N('te');
      if (b.length !== 1 || e.length !== 1) throw new Error('请选择 1 个块和 1 条表示方向的边');
      api.unrefine(b[0], e[0], num('inUnref', '系数'));
    }),
    opFuseEdges: () => run('合并边', () => {
      const e = N('te');
      if (e.length !== 2) throw new Error('请选择 2 条边（后选并入先选）');
      api.fuseEdges(e[0], e[1], $('ckMid').checked);
    }),
    opFuseFaces: () => run('合并面', () => {
      const f = N('tf');
      if (f.length !== 2) throw new Error('请选择 2 个块面（后选并入先选）');
      api.fuseFaces(f[0], f[1], $('ckMid').checked);
    }),
    opInsertHole: () => run('插入孔', () => '复制了 ' + api.insertHole(N('tf')) + ' 个顶点'),
    opFuseBlocks: () => run('合并两个块', () => {
      const b = N('tb');
      if (b.length !== 2) throw new Error('请选择 2 个共用一个面的块');
      api.fuseBlocks(b[0], b[1]);
    }),
    opJoinEdges: () => run('接合边', () => {
      const e = N('te');
      if (e.length !== 2) throw new Error('请选择 2 条首尾相接的边');
      api.joinEdges(e[0], e[1]);
    }),
    opGroupAdd: () => run('加入分组', () => { api.addToGroup(topoNames(), $('inGroup').value.trim()); }),
    opGroupDel: () => run('移出分组', () => { api.removeFromGroup(topoNames(), $('inGroup').value.trim()); }),
    opAlignSurf: () => run('对齐到几何面', () => {
      const v = N('tv'), s = N('gs'), ref = sel.filter(x => x.type === 'tv' || x.type === 'gp').map(nameOf);
      if (s.length !== 1 || ref.length !== 3 || !v.length || ref[0] !== v[0]) throw new Error('请先选要移动的顶点，再选确定直线的 2 个点（顶点或几何点），最后选 1 个几何面');
      api.alignOnSurface(ref[0], ref[1], ref[2], s[0]);
    }),
    opVertex: () => run('创建顶点', () => {
      const g = N('gp');
      return g.length ? g.map(p => api.vertex(p)).join(' ') : api.vertex([num('inVX'), num('inVY'), num('inVZ')]);
    }),
    opEdge: () => run('创建边', () => {
      const v = N('tv'), c = N('gc');
      if (c.length) return c.map(x => api.edge(x)).join(' ');
      if (v.length !== 2) throw new Error('请选择 2 个顶点，或选择几何线');
      return api.edge(v[0], v[1]);
    }),
    opFace: () => run('创建二维面', () => {
      const v = N('tv'), s = N('gs'), mode = $('selFaceMode').value;
      if (s.length) return s.map(x => api.face(x, { mode, assoc: $('ckFaceAssoc').checked })).join(' ');
      if (v.length !== 4) throw new Error('请按绕一圈的顺序选 4 个顶点，或选择几何面');
      return api.face(v);
    }),
    opOgridF: () => run('面 O 型切分', () => {
      const r = api.ogridFaces(N('tf'), N('te'), num('inOgK', '比例'), num('inOgN', '层数'));
      return '新增 ' + r.ring.length + ' 个环绕面';
    }),
    opRevolve: () => run('旋转生成块', () => {
      const e = N('te');
      if (e.length > 1) throw new Error('最多选 1 条边作为 O 型线');
      return '生成 ' + api.revolve(e[0], $('selRevol').value, num('inRevK', '比例')).length + ' 个块';
    }),

    opAssoc: () => run('关联', () => {
      const t = geomTarget(), nv = N('tv'), ne = N('te'), nf = N('tf');
      if (!nv.length && !ne.length && !nf.length) throw new Error('请先选择拓扑顶点、边或面');
      api.associate(nv.concat(ne, nf), t, $('ckMove').checked);
      return nv.length + ' 顶点 / ' + ne.length + ' 边 / ' + nf.length + ' 面 → ' + ({ P: '几何点 ', C: '几何线 ', S: '几何面 ' }[t[0]]) + t;
    }),
    opEdgeShape: () => run('设置边形状', () => {
      const mode = $('selEdgeShape').value, o = { parallel: $('ckShapePar').checked }, nt = $('inShapeNrm').value.trim();
      if (mode === 'section' && nt) o.normal = nt.split(/[\s,]+/).map(Number);
      const r = api.setEdgeShape(N('te'), mode, o);
      return BH.EDGE_SHAPES[mode] + '：' + r.set + ' 条边' + (r.skipped.length ? '；' + r.skipped.length + ' 条平行边不适用，保持原样（' + r.skipped.slice(0, 6).join(' ') + (r.skipped.length > 6 ? ' …' : '') + '）' : '');
    }),
    opUnassoc: () => run('取消关联', () => {
      const e = N('tv').concat(N('te'), N('tf'));
      if (!e.length) throw new Error('请先选择拓扑顶点、边或面');
      api.unassociate(e);
    }),
    opAutoV: () => run('顶点自动关联', () => '关联 ' + api.autoAssocVertices(num('inAssocTol', '容差'), undef(N('tv')), $('ckMove').checked) + ' 个顶点'),
    opAutoE: () => run('边自动关联', () => '关联 ' + api.autoAssocEdges(undef(N('te'))) + ' 条边'),
    opAutoF: () => run('面自动关联', () => '关联 ' + api.autoAssocFaces(undef(N('tf'))) + ' 个面'),
    opAutoAll: () => run('一键自动关联', () => {
      const r = api.autoAssociate(num('inAssocTol', '容差'), $('ckMove').checked);
      return '顶点 ' + r.vertices + ' / 边 ' + r.edges + ' / 面 ' + r.faces;
    }),

    opDefN: () => run('默认段数', () => { api.setDefaultN(num('inDefN', '段数')); }),
    opEdgeN: () => run('设置段数', () => { api.setN(N('te'), num('inEdgeN', '段数')); }),
    opSize: () => run('按尺寸设段数', () => { api.setSize(num('inSize', '单元尺寸'), undef(N('te'))); }),
    opLaw: () => run('设置分布律', () => {
      const es = sel.filter(s => s.type === 'te');
      const type = $('inLaw').value, law = { type };
      if (type === 'geo1') { law.type = 'geo'; law.s1 = num('inLawS1'); }
      if (type === 'geo' || type === 'bigeo') law.r = num('inLawR');
      if (type === 'bigeo') law.r2 = num('inLawR2');
      if (type === 'hyp') { law.s1 = num('inLawS1'); law.s2 = num('inLawS2'); }
      if (type === 'beta') law.beta = num('inLawB');
      const from = es.map(s => { const [a, b] = parseKey(s.id); return 'N' + (s.t != null && s.t > 0.5 ? b : a); });
      api.setLaw(es.map(nameOf), law, { parallel: $('ckLawPar').checked, from });
      if (!show.en) { show.en = true; document.querySelector('[data-show=en]').checked = true; }
    }),
    opLawRev: () => run('反向', () => { api.reverseLaw(N('te')); }),

    opMesh: () => run('生成网格', () => {
      const t0 = performance.now();
      return after(api.$mesh(undef(N('tb'))), m => m.hexa + ' 个六面体 / ' + m.nodes + ' 个节点，最小质量 ' + m.qmin.toFixed(3) + (m.negative ? '，负体积 ' + m.negative + ' 个' : '') + '，用时 ' + ((performance.now() - t0) / 1000).toFixed(2) + ' s');
    }),
    opMeshClear: () => run('清除网格', () => { api.clearMesh(); }),
    opSmooth: () => run('光顺', () => { const q0 = model.mesh ? model.mesh.qmin : 0; return after(api.$smooth(num('inSmooth', '迭代')), m => '最小质量 ' + q0.toFixed(3) + ' → ' + m.qmin.toFixed(3)); }),
    opQThr: () => { view.qthr = parseFloat($('inQThr').value) || 1; rebuildMesh(); },

    opBDF: () => run('导出 BDF', () => after(api.$exportBDF('blockhex.bdf', { E: $('inE').value, nu: $('inNu').value, rho: $('inRho').value }), r => r.grid + ' GRID / ' + r.chexa + ' CHEXA' + (r.cpenta ? ' / ' + r.cpenta + ' CPENTA' : '') + (r.cpyram ? ' / ' + r.cpyram + ' CPYRAM' : '') + (r.cquad4 ? ' / ' + r.cquad4 + ' CQUAD4' : ''))),
    opVTK: () => run('导出 VTK', () => announced(() => { api.exportVTK('blockhex.vtk'); })),
    opMSH: () => run('导出 Fluent MSH', () => { const scale = num('inCfdScale', '缩放系数'); return announced(() => cfdReport(api.exportMSH('blockhex.msh', { scale }))); }),
    opCGNS: () => run('导出 CGNS', () => { const scale = num('inCfdScale', '缩放系数'); return announced(() => cfdReport(api.exportCGNS('blockhex.cgns', { scale }))); }),
    opSave: () => saveSession(), opOpen: () => $('fileSession').click(),
    opImport: () => $('fileStep').click(),
    opJoinGeom: () => run('合并几何', () => {
      const s = N('gs'), c = N('gc');
      if (s.length < 2 && c.length < 2) throw new Error('请先选择至少 2 个几何面，或至少 2 条首尾相连的几何线');
      const r = [];
      if (s.length >= 2) r.push(s.length + ' 个面 → ' + api.joinSurfaces(s));
      if (c.length >= 2) r.push(c.length + ' 条线 → ' + api.joinCurves(c));
      return r.join('，');
    }),
    // Magix3D: Session > Reinitialiser -> Context::clearSession() empties geometry, topology, mesh, groups and the command history
    opNew: () => {
      const n = model.geom.solids.length + model.geom.surfaces.length + Object.keys(model.st.blocks).length + Object.keys(model.st.verts).length;
      if (n && !confirm('新建会话会清空当前的几何、分块、网格和操作记录，且不能撤销。继续吗？')) return;
      stopPlay(); api.reset(); api.setRecorded([]);
      play.steps.length = 0; play.idx = 0; play.active = false; play.diff = null;
      refreshAll(); updatePlayBar(true); log('已新建会话');
    },
    opClearGeom: () => { if (playbackGuard()) return; api.clearGeometry(); refreshAll(); log('已清空几何，原有的几何关联和撤销记录一并清除'); }
  };

  const cfdReport = r => r.cells + ' 个单元 / ' + r.nodes + ' 个节点 / ' + r.faces + ' 个面；单元区 ' + r.cellZones.map(z => z.name + '(' + z.cells + ')').join(' ') +
    '；边界 ' + r.boundaries.map(z => z.name + ':' + z.type + '(' + z.faces + ')').join(' ');
  let lastDownload = null;
  function download(name, text) {
    lastDownload = { name, text };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ------------------------------------------------------------------ scripts and long operations
  // While a script runs the view follows it: after each command the script API calls host.tick (see BH.steppable in
  // script.js). The tick draws the model as it is now, marks what the command changed the way the step playback does,
  // shows which step is running and waits until the browser has painted. Everything that could change the model under
  // the running script is locked meanwhile; turning, panning and zooming the view stay available.
  // A long operation (a big mesh, its export …) runs in slices, from a script or from a button: between two slices
  // the script API calls host.progress and host.breathe, so the status bar shows how far it is and the page keeps
  // drawing and reacting. What cannot be sliced (reading a STEP file in the geometry kernel, commands inside a
  // callback of a script) is announced before it starts; the moving bar of the status line is animated by the
  // compositor, which keeps it going while the script thread is busy.
  let scriptBusy = false, busyWhat = '', inScript = false, longOp = null;
  const live = { n: 0, mesh: null, spent: 0 };   // commands done in this run, the mesh on screen, time spent drawing
  // resolves in the next frame (what is on the page now is painted in that frame or the one before), or after 50 ms
  // when no frame comes (a window that is not being drawn)
  const nextPaint = () => new Promise(res => {
    const t = setTimeout(res, 50);
    requestAnimationFrame(() => { clearTimeout(t); res(); });
  });
  // lets the page draw and handle input. A hidden page gets no frames and its timers are slowed down: only give way.
  const giveWay = new MessageChannel(), waiting = [];
  giveWay.port1.onmessage = () => { const f = waiting.shift(); if (f) f(); };
  const breathe = () => (document.hidden ? new Promise(res => { waiting.push(res); giveWay.port2.postMessage(0); }) : nextPaint());
  function setBusy(on, what) {
    scriptBusy = on; busyWhat = on ? what || '' : '';
    if (!on) { longOp = null; inScript = false; }
    document.body.classList.toggle('busy', on);
    document.querySelectorAll('#titlebar button, #ribbon, #tree, #selList, #taskPanel, #filters, #playbar').forEach(el => { el.inert = on; });
    if (on) showProgress(); else { $('stProg').hidden = true; if ($('status').className === 'busy') { $('status').className = ''; $('status').textContent = ''; } }
  }
  const LONGNAME = { surfaceDeviation: '计算网格到几何面的距离', importStep: '导入几何' };
  function showProgress() {
    if (!scriptBusy) return;
    const s = play.steps[play.steps.length - 1], st = $('status'), bar = $('stProg');
    let t = inScript ? '正在执行第 ' + (live.n + 1) + ' 步…' + (live.n && s ? '　已完成第 ' + live.n + ' 步：' + (STEPNAME[s.name] || s.name) : '') : busyWhat + '…';
    bar.hidden = !(longOp && longOp.p.total > 0);
    if (longOp) {
      const p = longOp.p, what = LONGNAME[longOp.name] || STEPNAME[longOp.name] || longOp.name, isCmd = longOp.name in STEPNAME;
      const pct = p.total > 0 ? Math.min(100, Math.floor(100 * p.done / p.total)) : 0;
      const detail = p.total > 0 ? '　' + (p.unit ? p.unit + ' ' + Math.floor(p.done) + ' / ' + p.total + '　' : '') + pct + '%' : (p.note ? '　' + p.note : '');
      if (inScript) t = (isCmd ? '正在执行第 ' + (live.n + 1) + ' 步：' : '已完成 ' + live.n + ' 步，') + what + detail;
      else t = '正在' + what + detail;
      bar.firstChild.style.width = pct + '%';
    }
    st.className = 'busy';
    st.textContent = t;
    $('stCounts').textContent = counts();
  }
  // the distance of a big mesh to the geometry is measured in slices before the quality panel asks for it
  async function measureDeviation() {
    if (!model.mesh) return;
    try { await api.$surfaceDeviation(); } catch (e) { /* the panel reports it */ }
  }
  async function scriptTick() {
    if (document.hidden) return;   // nobody sees the page and it gets no frames: do not spend time drawing
    const t0 = performance.now(), i = play.steps.length - 1;
    try {
      if (i >= 0) { play.active = true; play.diff = stepDiff(i); }
      for (const b of [...hidden]) if (!model.st.blocks[b]) hidden.delete(b);
      rebuildTopo();
      if (model.mesh !== live.mesh) { live.mesh = model.mesh; rebuildMesh(); }
      refreshSel();
      showProgress();
    } catch (e) { console.error(e); }   // a drawing problem must not stop the script
    await nextPaint();
    // optional: every shown step stays on screen for at least this long
    const dwell = +$('selStepDwell').value - (performance.now() - t0);
    if (dwell > 0) await new Promise(res => setTimeout(res, dwell));
    live.spent += performance.now() - t0;
  }
  async function runScript(code) {
    if (scriptBusy) return false;
    stopPlay();
    if (viewingPast()) showStep(play.steps.length - 1);
    play.active = false; play.diff = null;
    scriptOut.length = 0; $('scriptOut').textContent = '';
    live.n = 0; live.mesh = model.mesh; live.spent = 0;
    setBusy(true, '脚本正在运行'); inScript = true; showProgress();
    const t0 = performance.now(), sec = ms => (ms / 1000).toFixed(2) + ' s';
    let ok = true;
    try {
      showProgress(); if (!document.hidden) await nextPaint();
      await api.run(code, { stepping: true });
      await measureDeviation();
      play.active = false; play.diff = null;
      refreshAll(); setView('fit');
      log('脚本运行完成，用时 ' + sec(performance.now() - t0) + '（共 ' + live.n + ' 步，其中逐步显示 ' + sec(live.spent) + '）');
    } catch (e) {
      ok = false;
      const m = /<anonymous>:(\d+):\d+/.exec(e.stack || '');
      const where = m ? '（脚本第 ' + (+m[1] - 2) + ' 行）' : '';
      scriptOut.push('错误' + where + '：' + e.message); $('scriptOut').textContent = scriptOut.join('\n');
      play.active = false; play.diff = null;
      refreshAll();
      log('脚本出错' + where + '：' + e.message, true);
    } finally {
      setBusy(false);
    }
    return ok;
  }

  // ------------------------------------------------------------------ import / session
  const b64ToBytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  function bytesToB64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function getOcct() {
    if (!occt) {
      log('正在初始化 OpenCascade 内核…');
      occt = await occtimportjs({ wasmBinary: b64ToBytes(window.OCCT_WASM_B64) });
      const oc = occt, pt = r => (r ? [r[0], r[1], r[2]] : null);
      // the rebuilt wasm keeps the B-Rep shapes of an import and projects on them (vendor/occt-kernel)
      if (oc.ProjectOnFace) BH.exactKernel = {
        projectFace: (id, p) => pt(oc.ProjectOnFace(id, p[0], p[1], p[2])), projectEdge: (id, p) => pt(oc.ProjectOnEdge(id, p[0], p[1], p[2])),
        release: () => oc.ReleaseShapes(), raw: oc
      };
    }
    return occt;
  }
  async function importBytes(name, u8, silent, deflection) {
    const oc = await getOcct();
    const prm = { linearDeflectionType: 'bounding_box_ratio', linearDeflection: deflection > 0 ? +deflection : parseFloat($('inDefl').value), angularDeflection: 0.1, keepShapes: true };
    const ext = name.toLowerCase().split('.').pop();
    const res = ext === 'igs' || ext === 'iges' ? oc.ReadIgesFile(u8, prm) : ext === 'brep' ? oc.ReadBrepFile(u8, prm) : oc.ReadStepFile(u8, prm);
    if (!res || !res.success || !res.meshes.length) throw new Error('无法读取 ' + name);
    const n0 = model.geom.solids.length;
    BH.buildGeometry(res, name, model.geom);
    model.sources.push({ name, b64: bytesToB64(u8) });
    fileCache[name] = u8;
    rebuildGeom();
    const d = diag();
    $('inAssocTol').value = fmt(d * 1e-3); $('inSize').value = fmt(d / 20);
    const b = model.geom.bbox;
    ['bx0', 'by0', 'bz0'].forEach((id, k) => { $(id).value = fmt(b[0][k]); });
    ['bx1', 'by1', 'bz1'].forEach((id, k) => { $(id).value = fmt(b[1][k]); });
    if (!silent) {
      setView('fit'); refreshAll();
      const g = model.geom, kinds = {};
      g.surfaces.forEach(s => { kinds[fitName(s)] = (kinds[fitName(s)] || 0) + 1; });
      log('导入 ' + name + '：' + (g.solids.length - n0) + ' 个体；曲面 ' + Object.entries(kinds).map(([k, v]) => k + ' ' + v).join('，'));
    }
  }
  async function importFiles(files) {
    if (playbackGuard()) return;
    for (const f of files) {
      try { fileCache[f.name] = new Uint8Array(await f.arrayBuffer()); await api.importStep(f.name); }
      catch (e) { log('导入 ' + f.name + ' 失败：' + e.message, true); }
    }
  }
  function saveSession() {
    const j = model.toJSON();
    j.hidden = [...hidden];
    download('blockhex_session.json', JSON.stringify(j));
    log('会话已保存');
  }
  async function loadSession(text) {
    try {
      const j = JSON.parse(text);
      if (j.format !== 'blockhex-1') throw new Error('不是 BlockHex 会话文件');
      stopPlay();
      model.clearGeometry();
      for (const s of j.sources || []) await importBytes(s.name, b64ToBytes(s.b64), true);
      for (const jn of j.joins || []) model.joinGeometry(jn.t, jn.ids);
      rebuildGeom();
      model.loadState(j.st);
      hidden.clear(); (j.hidden || []).forEach(b => hidden.add(b));
      sel.length = 0;
      setView('fit'); refreshAll();
      api.note('此处打开了会话文件，之前的录制不能用来重现当前状态');
      play.steps.length = 0; pushStep('// 打开会话', 'session');
      log('会话已打开：' + Object.keys(model.st.blocks).length + ' 个块');
    } catch (e) { log('打开会话失败：' + e.message, true); }
  }

  // ------------------------------------------------------------------ ribbon and task panel
  // One ribbon per tab, in groups of [kind, id, label, icon]. Kind t opens the task <div data-task=id> of the tab in the
  // floating panel, o runs OPS[id] directly, b only creates a button with that element id (bound in bind()).
  const RIBBON = {
    file: [['会话', [['o', 'opNew', '新建会话', 'new'], ['b', 'btnOpen', '打开会话', 'open'], ['b', 'btnSave', '保存会话', 'save']]],
      ['帮助', [['t', 'start', '开始', 'start'], ['b', 'btnHelp', '操作说明', 'help']]]],
    geom: [['导入', [['t', 'import', '导入', 'import']]], ['编辑', [['t', 'join', '合并面/线', 'join']]], ['显示', [['t', 'display', '显示', 'display']]]],
    block: [['创建', [['t', 'create', '创建块', 'create'], ['t', 'extrude', '拉伸', 'extrude']]], ['切分', [['t', 'split', '切分', 'split'], ['t', 'ogrid', 'O型切分', 'ogrid']]],
      ['编辑', [['t', 'delete', '删除', 'delete'], ['t', 'merge', '合并', 'merge'], ['t', 'copy', '复制/提取', 'copy']]], ['管理', [['t', 'group', '分组', 'group']]]],
    twod: [['创建', [['t', 'v2d', '点/边/面', 'v2d']]], ['编辑', [['t', 'ogridf', '面O型切分', 'ogridf'], ['t', 'revolve', '旋转成块', 'revolve']]]],
    vert: [['位置', [['t', 'coord', '坐标', 'coord'], ['t', 'drag', '拖动', 'drag'], ['t', 'align', '对齐/投影', 'align']]], ['变换', [['t', 'transform', '变换', 'transform']]]],
    assoc: [['关联', [['t', 'manual', '手动关联', 'manual'], ['t', 'auto', '自动关联', 'auto']]]],
    disc: [['离散', [['t', 'count', '段数', 'count'], ['t', 'law', '分布律', 'law']]]],
    mesh: [['体网格', [['o', 'opMesh', '六面体', 'mesh'], ['o', 'opMeshClear', '清除', 'meshclear'], ['t', 'generate', '生成/光顺', 'smooth']]], ['检查', [['t', 'quality', '质量', 'quality'], ['t', 'clip', '剖切', 'clip']]]],
    export: [['结构', [['t', 'bdf', 'BDF/VTK', 'bdf']]], ['流体', [['t', 'cfd', 'MSH/CGNS', 'cfd']]], ['会话', [['t', 'session', '会话', 'save']]]],
    script: [['脚本', [['t', 'editor', '脚本', 'editor'], ['t', 'record', '操作录制', 'record']]]]
  };
  const ui = { tab: 'geom', task: {} };
  function buildRibbon() {
    const box = $('ribbon');
    for (const tab in RIBBON) {
      const rt = document.createElement('div');
      rt.className = 'rtab'; rt.dataset.ribbon = tab; rt.hidden = true;
      for (const [gname, items] of RIBBON[tab]) {
        const g = document.createElement('div');
        g.className = 'rgroup';
        g.innerHTML = '<div class="ritems"></div><div class="rname"></div>';
        g.lastChild.textContent = gname;
        for (const [kind, id, text, icon] of items) {
          const b = document.createElement('button');
          b.className = 'rb';
          b.innerHTML = '<svg><use href="#i-' + icon + '"/></svg><span></span>';
          b.lastChild.textContent = text;
          if (kind === 't') { b.dataset.task = id; b.onclick = () => setTask(id); }
          else if (kind === 'o') b.onclick = () => OPS[id]();
          else b.id = id;
          g.firstChild.appendChild(b);
        }
        rt.appendChild(g);
      }
      box.appendChild(rt);
    }
  }
  function setTab(tab) {
    ui.tab = tab;
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x.dataset.tab === tab));
    document.querySelectorAll('[data-ribbon]').forEach(r => { r.hidden = r.dataset.ribbon !== tab; });
    document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== tab; });
    $('dock').classList.toggle('wide', tab === 'script');
    setTask(ui.task[tab] || document.querySelector('[data-panel=' + tab + '] [data-task]').dataset.task);
  }
  function setTask(id) {
    ui.task[ui.tab] = id;
    let title = '';
    document.querySelectorAll('[data-panel=' + ui.tab + '] [data-task]').forEach(t => { t.hidden = t.dataset.task !== id; if (!t.hidden) title = t.dataset.title; });
    document.querySelectorAll('[data-ribbon=' + ui.tab + '] [data-task]').forEach(b => b.classList.toggle('on', b.dataset.task === id));
    $('taskTitle').textContent = title;
    $('taskPanel').classList.remove('closed', 'min');
  }

  // the pane under the model manager: log, information on the selection, list of the selection
  function setSide(name) {
    document.querySelectorAll('[data-side]').forEach(b => b.classList.toggle('on', b.dataset.side === name));
    document.querySelectorAll('[data-sidepane]').forEach(p => { p.hidden = p.dataset.sidepane !== name; });
  }

  // ------------------------------------------------------------------ events
  function bind() {
    buildRibbon();
    for (const id in OPS) { const el = $(id); if (el) el.addEventListener('click', OPS[id]); }
    $('btnSave').onclick = saveSession; $('btnOpen').onclick = OPS.opOpen;
    $('btnUndo').onclick = () => { if (!playbackGuard() && model.undoStack.length) { api.undo(); refreshAll(); log('撤销'); } };
    $('btnRedo').onclick = () => { if (!playbackGuard() && model.redoStack.length) { api.redo(); refreshAll(); log('重做'); } };
    $('btnHelp').onclick = () => { $('help').hidden = false; };
    $('btnHelpClose').onclick = () => { $('help').hidden = true; };
    $('btnClearSel').onclick = clearSel;
    document.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => setView(b.dataset.view); });
    document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => setTab(b.dataset.tab); });
    setTab(ui.tab);
    $('btnTaskClose').onclick = () => $('taskPanel').classList.add('closed');
    $('btnTaskMin').onclick = () => $('taskPanel').classList.toggle('min');
    $('btnTaskShow').onclick = () => { const c = $('taskPanel').classList; if (c.contains('closed') || c.contains('min')) c.remove('closed', 'min'); else c.add('closed'); };
    $('btnFiltMin').onclick = () => $('filters').classList.toggle('min');
    document.querySelectorAll('[data-side]').forEach(b => { b.onclick = () => setSide(b.dataset.side); });
    document.querySelectorAll('[data-show]').forEach(c => {
      c.onchange = () => { show[c.dataset.show] = c.checked; if (c.dataset.show === 'en') rebuildTopo(); applyShow(); };
    });
    document.querySelectorAll('[data-f]').forEach(b => {
      b.onclick = () => { filt[b.dataset.f] = !filt[b.dataset.f]; b.classList.toggle('on', filt[b.dataset.f]); };
    });
    $('inGeomAlpha').oninput = e => { M.gs.opacity = +e.target.value; M.gs.depthWrite = M.gs.opacity >= 1; M.gs.needsUpdate = true; redraw(); };
    $('inTopoAlpha').oninput = e => { M.tf.opacity = +e.target.value; redraw(); };
    $('inColor').onchange = e => { view.color = e.target.value; rebuildMesh(); };
    $('inClipAxis').onchange = e => { view.clipAxis = +e.target.value; rebuildMesh(); };
    $('inClip').oninput = e => { view.clip = +e.target.value; if (view.clipAxis >= 0) rebuildMesh(); };
    $('fileStep').onchange = e => { importFiles([...e.target.files]); e.target.value = ''; };
    $('fileSession').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadSession(await f.text()); };
    const ex = $('selExample');
    Object.keys(window.BH_TEST_STEP || {}).forEach(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; ex.appendChild(o); });
    ex.onchange = async () => { const n = ex.value; ex.value = ''; if (n) { try { await api.importStep(n); } catch (e) { log(e.message, true); } } };

    $('pbFirst').onclick = () => { stopPlay(); showStep(0); };
    $('pbPrev').onclick = () => { stopPlay(); showStep(play.idx - 1); };
    $('pbNext').onclick = () => { stopPlay(); showStep(play.idx + 1); };
    $('pbLast').onclick = () => { stopPlay(); showStep(play.steps.length - 1); };
    $('pbPlay').onclick = togglePlay;
    $('pbCont').onclick = continueFromStep;
    $('pbSlider').oninput = e => { stopPlay(); showStep(+e.target.value); };
    $('pbList').onchange = e => { stopPlay(); showStep(+e.target.value); };
    $('pbSpeed').onchange = () => { if (play.timer) { stopPlay(); togglePlay(); } };
    const ss = $('selScript');
    Object.keys(window.BH_SCRIPTS || {}).forEach(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; ss.appendChild(o); });
    ss.onchange = () => { if (ss.value) $('scriptText').value = window.BH_SCRIPTS[ss.value]; };
    $('btnScriptRun').onclick = () => runScript($('scriptText').value);
    $('btnScriptOpen').onclick = () => $('fileScript').click();
    $('fileScript').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) { $('scriptText').value = await f.text(); ss.value = ''; } };
    $('btnScriptSave').onclick = () => download(ss.value || 'blockhex_script.js', $('scriptText').value);
    $('btnScriptApi').onclick = () => { $('scriptOut').textContent = BH.SCRIPT_HELP; };
    $('btnRecCopy').onclick = () => { $('scriptText').value = 'bh.reset();\n' + api.recorded.join('\n') + '\n'; ss.value = ''; };
    $('btnRecSave').onclick = () => download('blockhex_recorded.js', 'bh.reset();\n' + api.recorded.join('\n') + '\n');
    $('btnRecClear').onclick = () => api.clearRecorded();
    $('scriptText').addEventListener('keydown', e => { if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); $('btnScriptRun').click(); } });

    const vw = $('view');
    vw.addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('on'); });
    vw.addEventListener('dragleave', () => $('drop').classList.remove('on'));
    vw.addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('on'); importFiles([...e.dataTransfer.files]); });

    let drag = null;
    const xy = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      const [x, y] = xy(e);
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events have no capture */ }
      drag = { x0: x, y0: y, x, y, btn: e.button, shift: e.shiftKey, moved: false, mode: null };
      if (e.button === 0 && $('ckDrag').checked && !scriptBusy) {
        const v = pickPoint(PK.verts, x, y, 10);
        if (v) { drag.mode = 'vert'; drag.vid = v.id; drag.orig = model.vp(v.id).slice(); }
      }
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      const [x, y] = xy(e), dx = x - drag.x, dy = y - drag.y;
      if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) < 4) return;
      drag.moved = true; drag.x = x; drag.y = y;
      const mode = drag.mode || (drag.btn === 0 && !drag.shift ? 'rot' : 'pan'), ax = camAxes(), wpp = 2 * cam.zoom / H;
      if (mode === 'rot') { cam.q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-dy * 0.008, -dx * 0.008, 0))); updateCamera(); }
      else if (mode === 'pan') { cam.target.addScaledVector(ax.right, -dx * wpp).addScaledVector(ax.up, dy * wpp); updateCamera(); }
      else {
        const v = model.st.verts[drag.vid];
        let p = [0, 1, 2].map(k => drag.orig[k] + ax.right.getComponent(k) * (x - drag.x0) * wpp - ax.up.getComponent(k) * (y - drag.y0) * wpp);
        // Magix3D vertex positioning: free in the screen plane, or along X / Y / Z (keys x y z, space = free), or on a chosen curve / surface
        const lock = +$('selDragAxis').value, cg = $('ckDragGeom').checked ? sel.filter(q => q.type === 'gc' || q.type === 'gs') : [];
        if (lock >= 0) {
          const u = [0, 1, 2].map(k => k === lock ? 1 : 0), f = [ax.fwd.x, ax.fwd.y, ax.fwd.z], us = V.sub(u, V.mul(f, V.dot(u, f))), l2 = V.dot(us, us);
          p = l2 > 1e-6 ? V.add(drag.orig, V.mul(u, V.dot(V.sub(p, drag.orig), us) / l2)) : drag.orig.slice();
        }
        if (cg.length === 1) p = cg[0].type === 'gc' ? BH.curveProject(model.geom.curves[cg[0].id], p).p : BH.surfProject(model.geom.surfaces[cg[0].id], p);
        else if (v.a) p = model.assocProject(v.a, p);
        v.p = p;
        rebuildTopo(); rebuildHighlight();
      }
    });
    canvas.addEventListener('pointerup', e => {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.mode === 'vert' && d.moved) {
        const p = model.st.verts[d.vid].p.slice();
        model.st.verts[d.vid].p = d.orig;
        run('拖动顶点 N' + d.vid, () => { api.moveVertex('N' + d.vid, p, false); });
      } else if (!d.moved && d.btn === 0 && !scriptBusy) {
        const it = pick(d.x0, d.y0);
        if (it) { toggleSel(it); if (sel.length) setSide('info'); } else if (!e.ctrlKey) clearSel();
      }
    });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const [x, y] = xy(e), ax = camAxes(), nx = x / W * 2 - 1, ny = 1 - y / H * 2, z0 = cam.zoom;
      cam.zoom = Math.max(cam.R * 1e-5, z0 * Math.exp(e.deltaY * 0.0012));
      cam.target.addScaledVector(ax.right, nx * W / H * (z0 - cam.zoom)).addScaledVector(ax.up, ny * (z0 - cam.zoom));
      updateCamera();
    }, { passive: false });
    window.addEventListener('keydown', e => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (scriptBusy) { if (e.key.toLowerCase() === 'f') setView('fit'); return; }   // a running script: only the view may change
      if (e.ctrlKey && e.key.toLowerCase() === 'z') { if (!e.repeat) $('btnUndo').click(); e.preventDefault(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'y') { if (!e.repeat) $('btnRedo').click(); e.preventDefault(); }
      else if (e.key === 'Escape') { $('help').hidden = true; clearSel(); }
      else if (e.key === 'Delete') OPS.opDelete();
      else if ($('ckDrag').checked && 'xyz '.includes(e.key.toLowerCase())) { $('selDragAxis').value = 'xyz'.indexOf(e.key.toLowerCase()); log('拖动方向：' + $('selDragAxis').selectedOptions[0].textContent); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' && play.steps.length) $('pbPrev').click();
      else if (e.key === 'ArrowRight' && play.steps.length) $('pbNext').click();
      else if (e.key.toLowerCase() === 'f') setView('fit');
      else if (e.key >= '1' && e.key <= '8') document.querySelector('[data-f=' + FORDER[+e.key - 1] + ']').click();
    });
    new ResizeObserver(resize).observe($('view'));
  }

  // ------------------------------------------------------------------ start
  bind();
  setView('iso');
  resize(); refreshAll(); loop();
  log('就绪：导入 STEP，或在“文件”页的“开始”里选一个示例模型');

  window.BHApp = {
    model, sel, show, filt, hidden, view, cam, OPS, api, runScript, play, showStep, togglePlay, continueFromStep, importBytes, loadSession, setView, updateCamera, refreshAll, rebuildMesh, pick, toScreen, toggleSel, clearSel,
    get lastDownload() { return lastDownload; },
    get busy() { return scriptBusy; },
    render() { renderer.render(scene, camera); }
  };
  window.dispatchEvent(new Event('bh-ready'));
})();
