// draft.STEP 优化版：沿流道方向的特征线去掉，其余（绕流道一圈的截面特征线）保留。
// 做法：从小圆口出发一圈一圈往下游数，壁面自然分成若干"环带"。同一环带里两个面之间的线就是沿流向的特征线，
// 把这一带的面合并成一个几何面，线随之消失；相邻两个环带之间的线是截面特征线，合并成一条闭合线保留下来。
// 分块：每条截面特征线上放一圈 4 个块顶点，这一圈块边关联到特征线上；长的环带中间再加几个截面。
// 每个块的侧面只关联它所在环带的几何面，最后整体做 O 型切分，两个端口不包边。
bh.reset();
await bh.importStep('draft.STEP', { deflection: 0.0001 });
const q = Math.SQRT1_2, U = [1, 0, 0], SIZE = 30, PITCH = 260;   // 网格尺寸；环带长度超过 PITCH 就在中间加截面
const mid = (a, b) => V.lerp(a, b, 0.5);

// ---------- 几何：两个端口是平面；壁面按环带分组 ----------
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
  seams.push(Object.keys(cnt).filter(c => cnt[c] === 2));                           // 环带内部的线：沿流向，去掉
  loops.push(Object.keys(cnt).filter(c => cnt[c] === 1 && !front.includes(c)));     // 环带下游一圈：截面特征线，保留
}
bh.assert(done.size === bh.surfaces().length - 1, '全部壁面都分进了环带（' + bands.length + ' 个环带，' + bands.map(b => b.length).join('+') + ' 个面）');
const nSeam = seams.flat().length, nLoop = loops.flat().length;
bh.assert(nSeam + nLoop === bh.curves().length, '每条几何线要么沿流向、要么是截面线（' + nSeam + ' + ' + nLoop + ' = ' + bh.curves().length + '）');

// 对称面 x=0 上的沿流向线在合并之前先取样：环带里有内外两条时，用它们定中间截面的中心和朝向
const rough = loops.map(l => V.mean(l.map(c => bh.curveInfo(c).center)));
const sample = (c, from) => {
  const M = 400, flip = V.dist(bh.curvePoint(c, 0), from) > V.dist(bh.curvePoint(c, 1), from);
  const P = Array.from({ length: M + 1 }, (_, k) => bh.curvePoint(c, flip ? 1 - k / M : k / M));
  return P.map((p, k) => ({ p, t: V.norm(V.sub(P[Math.min(M, k + 1)], P[Math.max(0, k - 1)])) }));
};
const inPlane = c => [0, 0.25, 0.5, 0.75, 1].every(s => Math.abs(bh.curvePoint(c, s)[0]) < 1e-3);
const profiles = seams.map((l, i) => l.filter(inPlane).map(c => sample(c, rough[i])));

const bandS = bands.map(b => (b.length > 1 ? bh.joinSurfaces(b) : b[0]));
const loopC = loops.map(l => (l.length > 1 ? bh.joinCurves(l) : l[0]));
bh.print('去掉沿流向特征线 ' + nSeam + ' 条；保留截面特征线 ' + loopC.length + ' 圈（原 ' + nLoop + ' 段）：' + loopC.join(' '));

// ---------- 截面：中心 c、截面内指向弯肘内侧的方向 w、半宽 W（x 方向）、半高 h（w 方向） ----------
// 截面按跑道形看待（圆是 W=h 的特例），4 个角点放在两端半圆的 45° 处
const corner = (W, h) => (W >= h ? { a: W - h + h * q, b: h * q } : { a: W * q, b: h - W + W * q });
const nb = bands.length;
const LP = loopC.map(c => Array.from({ length: 720 }, (_, k) => bh.curvePoint(c, k / 720)));
const c0 = LP.map(P => V.mean(P));
const loopSec = LP.map((P, i) => {
  const flow = i < nb ? V.sub(c0[i + 1], c0[i]) : V.sub(c0[i], c0[i - 1]);
  let nr = [0, 0, 0];
  P.forEach((p, k) => { nr = V.add(nr, V.cross(V.sub(p, c0[i]), V.sub(P[(k + 1) % P.length], c0[i]))); });
  if (V.dot(nr, flow) < 0) nr = V.mul(nr, -1);
  const w = V.norm(V.cross(V.norm(nr), U)), ws = P.map(p => V.dot(V.sub(p, c0[i]), w));
  const lo = Math.min(...ws), hi = Math.max(...ws), W = Math.max(...P.map(p => Math.abs(p[0]))), h = (hi - lo) / 2;
  const c = V.add([0, c0[i][1], c0[i][2]], V.mul(w, (hi + lo) / 2));
  return Object.assign({ c, w, h, on: loopC[i] }, corner(W, h));
});
const between = (i, c, w, h) => {                                                    // 环带 i 中间的截面，半宽在环带面上量
  const W = Math.abs(bh.closestOn(bandS[i], V.add(c, V.mul(U, 3 * h))).p[0]);
  return Object.assign({ c, w, h, on: bandS[i] }, corner(W, h));
};
const S = [], segBand = [];
for (let i = 0; i < nb; i++) {
  const A = loopSec[i], B = loopSec[i + 1], extra = [];
  if (profiles[i].length === 2) {
    // 内侧每个点配一个外侧点，使连线垂直于两处切向的平分方向（截面大致垂直于流向）
    const side = P => V.dot(V.sub(P[0].p, A.c), A.w), [inner, outer] = side(profiles[i][0]) > side(profiles[i][1]) ? profiles[i] : [profiles[i][1], profiles[i][0]];
    const pairs = [];
    for (let k = 0, j = 0; k < inner.length; k++) {
      if (k === inner.length - 1) j = outer.length - 1;
      else if (k > 0) while (j < outer.length - 1 && V.dot(V.sub(outer[j].p, inner[k].p), V.add(inner[k].t, outer[j].t)) < 0) j++;
      pairs.push({ pi: inner[k].p, po: outer[j].p, c: mid(inner[k].p, outer[j].p) });
    }
    const arc = [0];
    for (let k = 1; k < pairs.length; k++) arc.push(arc[k - 1] + V.dist(pairs[k - 1].c, pairs[k].c));
    const len = arc[arc.length - 1], m = Math.max(1, Math.round(len / PITCH));
    for (let k = 1; k < m; k++) {
      const e = pairs[arc.findIndex(x => x >= k / m * len)];
      extra.push(between(i, e.c, V.norm(V.sub(e.pi, e.po)), V.dist(e.pi, e.po) / 2));
    }
  } else {
    const m = Math.max(1, Math.round(V.dist(A.c, B.c) / PITCH));
    for (let k = 1; k < m; k++) extra.push(between(i, V.lerp(A.c, B.c, k / m), V.norm(V.lerp(A.w, B.w, k / m)), A.h + (B.h - A.h) * k / m));
  }
  for (const s of [A].concat(extra)) { S.push(s); segBand.push(i); }
}
S.push(loopSec[nb]);
bh.print('截面 ' + S.length + ' 个：' + loopC.length + ' 个在特征线上，' + (S.length - loopC.length) + ' 个加在环带中间');

// ---------- 一串块：先建一个长条块，按截面数切开，再把每一圈 4 个顶点搬到特征线或环带面上 ----------
const n = S.length - 1, sgn = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
bh.block([-1, -1, 0], [1, 1, n]);
for (let i = 1; i < n; i++) bh.splitAt(bh.edgeAt([-1, -1, i]), [-1, -1, i]);
const ring = S.map((s, i) => sgn.map(([sx, sy]) => bh.vertexAt([sx, sy, i])));
S.forEach((s, i) => sgn.forEach(([sx, sy], k) => {
  const guess = V.add(s.c, V.add(V.mul(U, sx * s.a), V.mul(s.w, sy * s.b)));
  bh.moveVertex(ring[i][k], bh.closestOn(s.on, guess).p);
}));

// ---------- 关联：特征线上的一圈贴特征线，每个块的侧面贴所在环带的面，端面贴端口平面 ----------
const ringEdges = r => r.map((v, k) => bh.edgeBetween(v, r[(k + 1) % 4]));
S.forEach((s, i) => { if (s.on[0] === 'C') bh.associate(ring[i].concat(ringEdges(ring[i])), s.on, true); });
const quad = vs => bh.faceAt(V.mean(vs.map(v => bh.pos(v))));
for (let i = 0; i < n; i++) {
  bh.associate([0, 1, 2, 3].map(k => quad([ring[i][k], ring[i][(k + 1) % 4], ring[i + 1][(k + 1) % 4], ring[i + 1][k]])), bandS[segBand[i]], true);
}
const endA = quad(ring[0]), endB = quad(ring[n]);
bh.associate(endA, capA, false);
bh.associate(endB, capB, false);

// ---------- O 型切分（两个端口不包边），贴壁加密 ----------
bh.setSize(SIZE);
const v0 = ring[0][0], edgesAt = v => bh.edges().filter(e => e.slice(1).split('-').includes(v.slice(1)));
const before = edgesAt(v0);
bh.ogrid(bh.blocks(), [endA, endB], 0.6, 6);
const radial = edgesAt(v0).find(e => !before.includes(e));                              // 壁面顶点到内圈顶点的那条边
bh.setLaw(radial, { type: 'geo', r: 1.25 }, { parallel: true, from: v0 });
// 入口两圈特征线之间只有 8~10 mm，比网格尺寸薄：紧跟其后的长段沿流向从薄的一端等比放大，避免尺寸突变
for (let i = 1; i < n; i++) {
  const thin = V.dist(S[i - 1].c, S[i].c), len = V.dist(S[i].c, S[i + 1].c), N = Math.round(len / SIZE);
  if (!(thin < SIZE / 2 && len > 3 * SIZE)) continue;
  let lo = 1.0001, hi = 2;
  for (let it = 0; it < 60; it++) { const r = (lo + hi) / 2; if (len * (r - 1) / (Math.pow(r, N) - 1) > thin) lo = r; else hi = r; }
  bh.setLaw(bh.edgeBetween(ring[i][0], ring[i + 1][0]), { type: 'geo', r: +lo.toFixed(3) }, { parallel: true, from: ring[i][0] });
  bh.print('第 ' + (i + 1) + ' 段沿流向等比 ' + lo.toFixed(3) + '（上游薄段厚 ' + thin.toFixed(1) + ' mm）');
}

const m = bh.mesh();
const dev = bh.surfaceDeviation();
bh.print('块 ' + bh.counts().blocks + '，六面体 ' + m.hexa + '，节点 ' + m.nodes + '，最小质量 ' + m.qmin.toFixed(3) + '，平均 ' + m.qavg.toFixed(3) + '，负体积 ' + m.negative);
bh.print('边界节点到所在环带几何面的最大距离 ' + dev.max.toExponential(2) + ' mm（' + dev.nodes + ' 个节点）');
bh.exportBDF('draft_sections.bdf');
bh.assert(m.negative === 0, '没有负体积单元');
// 截面特征线上的节点放在 B-Rep 的边上，draft.STEP 里边和相邻面本身有约 4.5e-4 mm 的缝，偏差就是这个量
bh.assert(dev.max < 2e-3, '边界节点在所在环带的原始几何面上（偏差 < 2e-3 mm，即模型自身边与面的缝）');
