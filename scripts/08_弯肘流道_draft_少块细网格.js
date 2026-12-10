// draft.STEP，照 ICEM 的分法：沿流向只在少数几条截面特征线处切开，网格取细。
//   · 截面只取相距足够远的截面特征线（入口处两圈相距 8~10 mm 的特征线不要），直段中间不再加截面；
//   · 两条保留的截面线之间的壁面合并成一个几何面，里面的线（沿流向的、被跳过的截面线）随之消失；
//   · 沿流向的块边关联到这个几何面，每条边自己按弧长均匀布点；
//   · 尺寸按 ICEM 那套网格估计：大口一圈约 110 格、沿流向约 200 格，壁面单元约 16 mm。
// 和 ICEM 不同的一处：ICEM 整个弯肘是一个块；这里一段两端截面的夹角超过 MAXTURN 时，在中间加垂直于流向的截面
// （弯肘 75° 分成 4 个块）。
// 壁面上沿流向的块边的形状（SHAPE）：默认 smooth，边沿面走一条光顺线，在块顶点处和同一条线上的邻边切向连续，
// O 型内圈沿流向的边跟着壁面的边一起弯；chord 是 Magix3D 的"两端连线投到曲面上"，一条流向线在每个块顶点处都
// 拐一下；section 是过两端的平面和壁面的交线。
// 弯肘里加出来的截面圈的形状（RING）：默认 chord，可以取 section；取 smooth 会报错（圈上的边在顶点处没有同一条
// 线上的邻边可以定方向）。截面特征线上的圈沿特征线走，端口平面上的边和 O 型的径向边是直的，这些边没有形状可选。
// 截面 4 个角点：圆截面放在 45° 处；压扁的截面（弯肘之后的扩散段）照 ICEM 的分块，靠弯肘内侧（上面）的两个角点往中间收，
// 两点间距是下面两个角点的 TOP 倍，落在截面顶部的弧上；弯肘里加的截面在两端之间线性过渡。
// 参数：SIZE 网格尺寸；MINGAP 截面线离上一条保留的截面线不到这个距离就跳过；LAYERS / GROW 贴壁层数和等比；OGRID O 型内块角点的比例（0.75：按 10 层、等比 1.2，贴壁最外一层的厚度和内块的网格尺寸相当）；
//       TOP 压扁截面上面两个角点的间距比（1 = 和下面一样）；FLAT 宽高比超过它才算压扁；
//       SHAPE 壁面上沿流向的块边的形状：'smooth' | 'section' | 'chord'；RING 弯肘里加出来的截面圈的形状：'chord' | 'section'
bh.reset();
await bh.importStep('draft.STEP', { deflection: 0.0001 });
const SIZE = 16, MINGAP = 100, MAXTURN = 20, LAYERS = 10, GROW = 1.2, OGRID = 0.75, TOP = 0.5, FLAT = 1.1, SHAPE = 'smooth', RING = 'chord';
const q = Math.SQRT1_2, U = [1, 0, 0];
const mid = (a, b) => V.lerp(a, b, 0.5);

// ---------- 几何：从小圆口一圈一圈往下游数，壁面分成环带，环带之间是截面特征线 ----------
const planes = bh.surfaces({ type: 'plane' }).map(s => bh.surfaceInfo(s));
const capA = planes.find(i => i.center[2] > -130).name;                              // 小圆口
const capB = planes.reduce((a, b) => (a.center[1] < b.center[1] ? a : b)).name;      // 大圆口
const done = new Set([capA]), loops = [bh.surfaceInfo(capA).curves], bands = [], seams = [];
for (;;) {
  const front = loops[loops.length - 1];
  const band = [...new Set(front.flatMap(c => bh.curveInfo(c).surfaces))].filter(s => !done.has(s));
  if (band.includes(capB)) break;
  if (!band.length) throw new Error('环带没有走到大圆口');
  band.forEach(s => done.add(s));
  const cnt = {};
  for (const s of band) for (const c of bh.surfaceInfo(s).curves) cnt[c] = (cnt[c] || 0) + 1;
  bands.push(band);
  seams.push(Object.keys(cnt).filter(c => cnt[c] === 2));                           // 环带内部的线：沿流向
  loops.push(Object.keys(cnt).filter(c => cnt[c] === 1 && !front.includes(c)));     // 环带下游一圈
}
bh.assert(done.size === bh.surfaces().length - 1, '全部壁面都分进了环带（' + bands.length + ' 个环带，' + bands.map(b => b.length).join('+') + ' 个面）');

// 保留哪些截面线：两端必留，中间的离上一条保留的太近就跳过
const center = l => V.mean(l.map(c => bh.curveInfo(c).center)), last = loops.length - 1, keep = [0];
for (let i = 1; i < last; i++) if (V.dist(center(loops[i]), center(loops[keep[keep.length - 1]])) >= MINGAP && V.dist(center(loops[i]), center(loops[last])) >= MINGAP) keep.push(i);
keep.push(last);
// 对称面 x=0 上的沿流向线（弯肘内、外侧轮廓）在合并之前先取样：转角大的段靠它们定中间截面的中心和朝向
const sample = (c, from) => {
  const M = 400, flip = V.dist(bh.curvePoint(c, 0), from) > V.dist(bh.curvePoint(c, 1), from);
  const P = Array.from({ length: M + 1 }, (_, k) => bh.curvePoint(c, flip ? 1 - k / M : k / M));
  return P.map((p, k) => ({ p, t: V.norm(V.sub(P[Math.min(M, k + 1)], P[Math.max(0, k - 1)])) }));
};
const inPlane = c => [0, 0.25, 0.5, 0.75, 1].every(s => Math.abs(bh.curvePoint(c, s)[0]) < 1e-3);
const profiles = keep.slice(0, -1).map((k, j) => (keep[j + 1] === k + 1 ? seams[k].filter(inPlane).map(c => sample(c, center(loops[k]))) : []));
const nCurves = bh.curves().length;
const wall = keep.slice(0, -1).map((k, j) => { const f = bands.slice(k, keep[j + 1]).flat(); return f.length > 1 ? bh.joinSurfaces(f) : f[0]; });
const loopC = keep.map(k => (loops[k].length > 1 ? bh.joinCurves(loops[k]) : loops[k][0]));
bh.print('截面特征线 ' + loops.length + ' 圈，保留 ' + keep.length + ' 圈（第 ' + keep.map(k => k + 1).join('、') + ' 圈）；壁面 ' + bands.flat().length + ' 个面合并成 ' + wall.length + ' 段；几何线 ' + nCurves + ' → ' + bh.curves().length);

// ---------- 截面：中心 c、截面内指向弯肘内侧的方向 w、半宽 W（x 方向）、半高 h（w 方向） ----------
// 截面按跑道形看待（圆是 W=h 的特例），4 个角点放在两端半圆的 45° 处
const corner = (W, h) => (W >= h ? { a: W - h + h * q, b: h * q } : { a: W * q, b: h - W + W * q });
const LP = loopC.map(c => Array.from({ length: 720 }, (_, k) => bh.curvePoint(c, k / 720)));
const c0 = LP.map(P => V.mean(P)), nw = loopC.length - 1;
const loopSec = LP.map((P, i) => {
  const flow = i < nw ? V.sub(c0[i + 1], c0[i]) : V.sub(c0[i], c0[i - 1]);
  let nr = [0, 0, 0];
  P.forEach((p, k) => { nr = V.add(nr, V.cross(V.sub(p, c0[i]), V.sub(P[(k + 1) % P.length], c0[i]))); });
  if (V.dot(nr, flow) < 0) nr = V.mul(nr, -1);
  const w = V.norm(V.cross(V.norm(nr), U)), ws = P.map(p => V.dot(V.sub(p, c0[i]), w));
  const lo = Math.min(...ws), hi = Math.max(...ws), W = Math.max(...P.map(p => Math.abs(p[0]))), h = (hi - lo) / 2;
  const c = V.add([0, c0[i][1], c0[i][2]], V.mul(w, (hi + lo) / 2));
  return Object.assign({ c, w, h, nr: V.norm(nr), on: loopC[i], top: W > FLAT * h ? TOP : 1 }, corner(W, h));
});
// 转角大的段：内侧轮廓每个点配一个外侧点，使连线垂直于两处切向的平分方向，按中心线弧长等分取截面
const S = [], segWall = [];
for (let i = 0; i < nw; i++) {
  const A = loopSec[i], B = loopSec[i + 1], extra = [];
  const turn = Math.acos(Math.min(1, V.dot(A.nr, B.nr))) * 180 / Math.PI, m = Math.ceil(turn / MAXTURN - 1e-9);
  if (m > 1) {
    if (profiles[i].length !== 2) throw new Error('第 ' + (i + 1) + ' 段转了 ' + turn.toFixed(0) + '°，但没有内外两条对称面上的轮廓线可用来加截面');
    const side = P => V.dot(V.sub(P[0].p, A.c), A.w), [inner, outer] = side(profiles[i][0]) > side(profiles[i][1]) ? profiles[i] : [profiles[i][1], profiles[i][0]];
    const pairs = [];
    for (let k = 0, j = 0; k < inner.length; k++) {
      if (k === inner.length - 1) j = outer.length - 1;
      else if (k > 0) while (j < outer.length - 1 && V.dot(V.sub(outer[j].p, inner[k].p), V.add(inner[k].t, outer[j].t)) < 0) j++;
      pairs.push({ pi: inner[k].p, po: outer[j].p, c: mid(inner[k].p, outer[j].p) });
    }
    const arc = [0];
    for (let k = 1; k < pairs.length; k++) arc.push(arc[k - 1] + V.dist(pairs[k - 1].c, pairs[k].c));
    for (let k = 1; k < m; k++) {
      const e = pairs[arc.findIndex(x => x >= k / m * arc[arc.length - 1])], w = V.norm(V.sub(e.pi, e.po)), h = V.dist(e.pi, e.po) / 2;
      const W = Math.abs(bh.closestOn(wall[i], V.add(e.c, V.mul(U, 3 * h))).p[0]);                   // 半宽在壁面上量
      extra.push(Object.assign({ c: e.c, w, h, on: wall[i], top: A.top + (B.top - A.top) * k / m }, corner(W, h)));
    }
    bh.print('第 ' + (i + 1) + ' 段两端截面夹角 ' + turn.toFixed(0) + '°，中间加 ' + (m - 1) + ' 个截面');
  }
  for (const s of [A].concat(extra)) { S.push(s); segWall.push(wall[i]); }
}
S.push(loopSec[nw]);
const n = S.length - 1;

// ---------- 一串块：先建一个长条块，按截面数切开，再把每一圈 4 个顶点搬到截面特征线上 ----------
const sgn = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
bh.block([-1, -1, 0], [1, 1, n]);
for (let i = 1; i < n; i++) bh.splitAt(bh.edgeAt([-1, -1, i]), [-1, -1, i]);
const ring = S.map((s, i) => sgn.map(([sx, sy]) => bh.vertexAt([sx, sy, i])));
S.forEach((s, i) => sgn.forEach(([sx, sy], k) => {
  // 上面两个角点：水平位置收到 top 倍，高度相应从 45° 处抬到截面顶，再落到最近的特征线 / 壁面上
  const up = sy > 0 && s.top < 1, a = up ? s.a * s.top : s.a, b = up ? s.b + (s.h - s.b) * (1 - s.top) / (1 - TOP) : s.b;
  bh.moveVertex(ring[i][k], bh.closestOn(s.on, V.add(s.c, V.add(V.mul(U, sx * a), V.mul(s.w, sy * b)))).p);
}));

// ---------- 关联：截面特征线上的一圈贴特征线，块的侧面（连同沿流向的边）贴这一段的壁面，端面贴端口平面 ----------
const ringEdges = r => r.map((v, k) => bh.edgeBetween(v, r[(k + 1) % 4]));
S.forEach((s, i) => { if (s.on[0] === 'C') bh.associate(ring[i].concat(ringEdges(ring[i])), s.on, true); });
const quad = vs => bh.faceAt(V.mean(vs.map(v => bh.pos(v))));
for (let i = 0; i < n; i++) {
  bh.associate([0, 1, 2, 3].map(k => quad([ring[i][k], ring[i][(k + 1) % 4], ring[i + 1][(k + 1) % 4], ring[i + 1][k]])), segWall[i], true);
}
const endA = quad(ring[0]), endB = quad(ring[n]);
bh.associate(endA, capA, false);
bh.associate(endB, capB, false);

// ---------- 壁面上沿流向的块边的形状 ----------
const flowE = [], ringS = [];                                                             // 壁面上沿流向的边；加出来的截面圈
for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) flowE.push(bh.edgeBetween(ring[i][k], ring[i + 1][k]));
S.forEach((s, i) => { if (s.on[0] === 'S') ringS.push(...ringEdges(ring[i])); });
if (SHAPE !== 'chord') bh.setEdgeShape(flowE, SHAPE);

// ---------- O 型切分（两个端口不包边），贴壁等比加密 ----------
bh.setSize(SIZE);
const v0 = ring[0][0], edgesAt = v => bh.edges().filter(e => e.slice(1).split('-').includes(v.slice(1)));
const before = edgesAt(v0);
bh.ogrid(bh.blocks(), [endA, endB], OGRID, LAYERS);
const radial = edgesAt(v0).find(e => !before.includes(e));                              // 壁面顶点到内圈顶点的那条边
if (SHAPE !== 'chord') bh.setEdgeShape(flowE, SHAPE, { parallel: true });                // 连同 O 型内圈沿流向的边：跟着壁面弯
if (RING !== 'chord' && ringS.length) bh.setEdgeShape(ringS, RING);                        // 弯肘里加出来的截面圈
bh.setLaw(radial, { type: 'geo', r: GROW }, { parallel: true, from: v0 });

const m = bh.mesh();
const dev = bh.surfaceDeviation();
bh.print('块 ' + bh.counts().blocks + '，六面体 ' + m.hexa + '，节点 ' + m.nodes + '，最小质量 ' + m.qmin.toFixed(3) + '，平均 ' + m.qavg.toFixed(3) + '，负体积 ' + m.negative);
bh.print('边界节点到所在壁面段几何面的最大距离 ' + dev.max.toExponential(2) + ' mm（' + dev.nodes + ' 个节点）');
bh.exportBDF('draft_icem_style.bdf');
bh.assert(m.negative === 0, '没有负体积单元');
// 截面特征线上的节点放在 B-Rep 的边上，draft.STEP 里边和相邻面本身有约 4.5e-4 mm 的缝，偏差就是这个量
bh.assert(dev.max < 2e-3, '边界节点在所在壁面段的原始几何面上（偏差 < 2e-3 mm，即模型自身边与面的缝）');
