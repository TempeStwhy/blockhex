// draft.STEP：弯肘形流道，单位 mm。小圆口在上（z=-127.48，r=125，轴线沿 Z），向下经锥段进入弯肘段转向 -Y，
// 再经扁平扩散段到大圆口（y=-2307.93，r≈273.3）。
// 壁面在 STEP 里是 35 个碎面：这里把它们合并成一个几何面，块的侧面整体贴到它上面，碎边不参与分块。
// 分块方式和三通一样：一串块沿流向排开 → 侧面关联壁面 → 整体做 O 型切分，两个端口不包边。
bh.reset();
await bh.importStep('draft.STEP', { deflection: 0.0001 });
const q = Math.SQRT1_2, U = [1, 0, 0];
const mid = (a, b) => V.lerp(a, b, 0.5);

// ---------- 几何：两个端口是平面，其余全是壁面 ----------
const planes = bh.surfaces({ type: 'plane' }).map(s => bh.surfaceInfo(s));
const capA = planes.find(i => i.center[2] > -130).name;                              // 小圆口
const capB = planes.reduce((a, b) => (a.center[1] < b.center[1] ? a : b)).name;      // 大圆口
// 弯肘段在对称面 x=0 上的外侧、内侧两条母线，合并壁面之前先取样，用它们定中心线和各截面的朝向
const sample = (a, b) => {
  const pa = bh.pointAt(a), pb = bh.pointAt(b), M = 400;
  const c = bh.curves(i => i.ends.includes(pa) && i.ends.includes(pb))[0];
  const flip = V.dist(bh.curvePoint(c, 0), a) > V.dist(bh.curvePoint(c, 1), a);
  const P = Array.from({ length: M + 1 }, (_, k) => bh.curvePoint(c, flip ? 1 - k / M : k / M));
  return P.map((p, k) => ({ p, t: V.norm(V.sub(P[Math.min(M, k + 1)], P[Math.max(0, k - 1)])) }));
};
const outer = sample([0, 172.235, -686.857], [0, -999.747, -1214.7]);
const inner = sample([0, -179.812, -592.527], [0, -999.747, -911.661]);
// 内侧每个点配一个外侧点，使连线垂直于两处切向的平分方向（截面大致垂直于流向）；两端按模型自带的截面
const pairs = [];
for (let i = 0, j = 0; i < inner.length; i++) {
  if (i === inner.length - 1) j = outer.length - 1;
  else if (i > 0) while (j < outer.length - 1 && V.dot(V.sub(outer[j].p, inner[i].p), V.add(inner[i].t, outer[j].t)) < 0) j++;
  pairs.push({ pi: inner[i].p, po: outer[j].p, c: mid(inner[i].p, outer[j].p) });
}
const arc = [0];
for (let i = 1; i < pairs.length; i++) arc.push(arc[i - 1] + V.dist(pairs[i - 1].c, pairs[i].c));
const elbow = [0, 0.2, 0.4, 0.6, 0.8, 1].map(s => Object.assign({ s }, pairs[arc.findIndex(x => x >= s * arc[arc.length - 1] - 1e-9)]));

const wall = bh.joinSurfaces(bh.surfaces().filter(s => s !== capA && s !== capB));
const rimA = bh.joinCurves(bh.surfaceInfo(capA).curves);
const rimB = bh.joinCurves(bh.surfaceInfo(capB).curves);
bh.print('壁面 ' + wall + '（' + bh.surfaceInfo(wall).parts.length + ' 个碎面合并），小口边线 ' + rimA + '，大口边线 ' + rimB);

// ---------- 截面：中心 c、截面内指向弯肘内侧的方向 w、半高 h；半宽 W 在壁面上量 ----------
// 截面按跑道形看待（圆是 W=h 的特例），4 个角点放在两端半圆的 45° 处：x 方向 a=(W-h)+h/√2，w 方向 b=h/√2
const S = [];
const section = (c, w, h) => {
  const W = Math.max(h, Math.abs(bh.closestOn(wall, V.add(c, V.mul(U, 3 * h))).p[0]));
  S.push({ c, w, a: W - h + h * q, b: h * q });
};
section([0, 0, -127.479], [0, -1, 0], 125);                                            // 小圆口
section([0, 0, -501.856], [0, -1, 0], 170.44);                                         // 锥段末端
for (const e of elbow) section(e.c, V.norm(V.sub(e.pi, e.po)), V.dist(e.pi, e.po) / 2);   // 弯肘段：圆 → 跑道形
const cD = S[S.length - 1].c, cE = [0, -1895.85, -979.7545];
section(mid(cD, cE), [0, 0, 1], (151.518 + 234.9455) / 2);                             // 扁平扩散段中间
section(cE, [0, 0, 1], 234.9455);                                                      // 跑道形末端
section([0, -2307.93, -941.39], [0, 0, 1], 273.31);                                    // 大圆口

// ---------- 一串块：先建一个长条块，按截面数切开，再把每一圈 4 个顶点搬到壁面上 ----------
const n = S.length - 1, sgn = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
bh.block([-1, -1, 0], [1, 1, n]);
for (let i = 1; i < n; i++) bh.splitAt(bh.edgeAt([-1, -1, i]), [-1, -1, i]);
const ring = S.map((s, i) => sgn.map(([sx, sy]) => bh.vertexAt([sx, sy, i])));
S.forEach((s, i) => sgn.forEach(([sx, sy], k) => {
  const guess = V.add(s.c, V.add(V.mul(U, sx * s.a), V.mul(s.w, sy * s.b)));
  bh.moveVertex(ring[i][k], bh.closestOn(i === 0 ? rimA : i === n ? rimB : wall, guess).p);
}));

// ---------- 关联：端口一圈贴边线，侧面贴壁面，端面贴端口平面 ----------
const ringEdges = r => r.map((v, k) => bh.edgeBetween(v, r[(k + 1) % 4]));
bh.associate(ring[0].concat(ringEdges(ring[0])), rimA, true);
bh.associate(ring[n].concat(ringEdges(ring[n])), rimB, true);
const endA = bh.faceAt(V.mean(ring[0].map(v => bh.pos(v)))), endB = bh.faceAt(V.mean(ring[n].map(v => bh.pos(v))));
bh.associate(bh.boundaryFaces().filter(f => f !== endA && f !== endB), wall, true);
bh.associate(endA, capA, false);
bh.associate(endB, capB, false);

// ---------- O 型切分（两个端口不包边），贴壁一层加密 ----------
bh.setSize(30);
const v0 = ring[0][0], edgesAt = v => bh.edges().filter(e => e.slice(1).split('-').includes(v.slice(1)));
const before = edgesAt(v0);
bh.ogrid(bh.blocks(), [endA, endB], 0.6, 6);
const radial = edgesAt(v0).find(e => !before.includes(e));                              // 壁面顶点到内圈顶点的那条边
bh.setLaw(radial, { type: 'geo', r: 1.25 }, { parallel: true, from: v0 });

const m = bh.mesh();
const dev = bh.surfaceDeviation();
bh.print('块 ' + bh.counts().blocks + '，六面体 ' + m.hexa + '，节点 ' + m.nodes + '，最小质量 ' + m.qmin.toFixed(3) + '，平均 ' + m.qavg.toFixed(3) + '，负体积 ' + m.negative);
bh.print('边界节点到关联几何面的最大距离 ' + dev.max.toExponential(2) + ' mm（' + dev.nodes + ' 个节点）');
// 自由曲面投影到 STEP 的原始几何（B-Rep）。独立核对：在两处已知半径的圆弧上取点，量它们到壁面的距离
// （按三角化投影时这个数是弦高误差 0.046 mm；圆弧的坐标是从模型上量出来的，只准到千分之几毫米）
let chord = 0;
for (let k = 0; k < 720; k++) {
  const t = k * Math.PI / 360;
  chord = Math.max(chord, bh.closestOn(wall, [125 * Math.cos(t), 125 * Math.sin(t), -132.5]).d);
  if (Math.cos(t) > 0) for (const sx of [-1, 1]) chord = Math.max(chord, bh.closestOn(wall, [sx * (179.499 + 151.518 * Math.cos(t)), -999.747, -1063.1805 + 151.518 * Math.sin(t)]).d);
}
bh.print('已知半径的圆弧（r=125 圆柱段、弯肘出口 r=151.5）上的抽样点到壁面的距离最大 ' + chord.toFixed(3) + ' mm');
bh.exportBDF('draft.bdf');
bh.assert(m.negative === 0, '没有负体积单元');
bh.assert(dev.max < 1e-6, '边界节点在原始几何面上（偏差 < 1e-6 mm）');
bh.assert(chord < 0.01, '壁面投影用的是原始几何而不是三角化（抽样点距离 < 0.01 mm）');
