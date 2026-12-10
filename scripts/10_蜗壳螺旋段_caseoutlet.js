// 蜗壳螺旋段（caseoutlet.STEP），单位 mm。
// 流向：y=0 截面（源面，在整机里接进口管）→ 绕 Z 轴顺时针转 333° → 隔舌处的封头。
// 出口是 r=496.658、高 35.4 的圆柱带（通向固定导叶），沿整个螺旋段都有。
// 截面形状：一个圆，靠轴一侧被"座环"顶进来一块：出口带 E-E，两边各有一圈 R≈9.5 的圆唇（K 是唇的最外点），再经喉部壁面到
// 与外圆弧相交的棱线 C（进口处夹角约 80°，到隔舌处只剩 30°）。
// 分块：每个截面只有一个内部顶点 X，把截面分成 2×2 四个块，没有 O 型层（截面图：左边是轴，右边是外壁）：
//
//        C+ ──────────────╮           壁面上 8 个顶点：棱线 C±、圆唇最外点 K±、出口带的两个角 E± 和中点 M、
//          ╲ 喉部壁面       ╲                           外圆弧上离轴最远的 P；X 在 M-P 连线上靠 M 一侧
//           ╲    上外        ╲         C+ → K+ → E+ 是上侧的内侧壁面（喉部壁面 + 圆唇），下侧对称
//         E+─K+ ╲            │        C- → P → C+ 是外圆弧（外壁），E- → M → E+ 是出口带
//         │ 上内  ╲           │
//         M ───── X ──────── P        四个块：上外 [C+ K+ X P]、上内 [K+ E+ M X]、下内 [X M E- K-]、下外 [P X K- C-]
//         │ 下内  ╱           │        从外壁往里的两条边 C-K、P-X 是另一层：NW 段，贴外壁第一层 H1
//         E-─K- ╱            │        从内侧壁面往中线（P-X-M）方向的三条边 C-P、K-X、E-M 是同一层：
//           ╱    下外        ╱         NV 段（NV+1 个节点），贴壁第一层 H1，上下两侧对称
//          ╱               ╱
//        C- ──────────────╯
//
// 沿流向排成一串（源面，每 10° 一个截面，最后几个截面逐步转到封头的斜面上），共 36 段 × 4 = 144 个块。
// 源面的拓扑也是这 4 个面，和脚本 09（进口管）y=0 截面现在的分块（7 块加一圈 O 型）不一样。
bh.reset();
await bh.importStep('caseoutlet.STEP', { deflection: 0.0001 });
const R0 = 496.658, H = 17.7, RAD = Math.PI / 180, SG = [-1, 1];
const SIZE = 18;                                                                       // 流向的网格尺寸
// 内侧壁面（喉部壁面 + 圆唇）的法向分布：NV 段（NV+1 = 25 个节点），第一层 H1，等比。段数和第一层是定死的，
// 公比由每条边的长度算出来（名义 1.2：0.1 起、24 段、公比 1.2 的总长是 39.2 mm；边比它长公比就大，短就小）
const NV = 24, H1 = 0.1;
// 外壁（外圆弧）的法向分布和内侧壁面一样：NW 段（NW+1 = 25 个节点），第一层 H1，等比，公比同样由边长算出来。
// 这一层是 C-K（沿喉部壁面，从棱线 C 起算）和 P-X（从外壁上的 P 起算）
const NW = 24, NLIP = 4;                                                              // NLIP：圆唇下半圈（K-E）的段数
// K-X 这条边从圆唇出发时沿壁面法向直走 DEPTH，再弯向 X（壁面正交）：圆唇是一个半圆，贴壁的网格线要从它上面各点沿法向出去，
// K-X 如果是直线（斜着朝下指向 X），圆唇上半圈那一段的贴壁层就会翻到壁面里面去
const DEPTH = 3;
const XF = 0.2, XGAP = 12;                                                            // X 在 M-P 连线上的位置（从 M 起算的比例）；截面小的地方 X 至少比圆唇最外点再往外 XGAP
const cyl = (r, deg, z) => [r * Math.cos(deg * RAD), r * Math.sin(deg * RAD), z];
const rad = p => Math.hypot(p[0], p[1]);
const [VSP] = bh.solids();
const curveNear = (v, p) => {
  let best = null, bd = Infinity;
  for (const c of bh.curves(i => i.solid === v)) { const d = bh.closestOn(c, p).d; if (d < bd) { bd = d; best = c; } }
  return best;
};
const sample = (c, M) => Array.from({ length: M + 1 }, (_, k) => bh.curvePoint(c, k / M));
const on = x => p => bh.closestOn(x, p).p;

// ---------- 螺旋段的几何 ----------
const sSp = bh.surfaces(i => i.solid === VSP).map(s => bh.surfaceInfo(s));
const stripSp = bh.joinSurfaces(sSp.filter(i => i.type === 'cyl').map(i => i.name));
const diag = i => V.dist(i.bbox[0], i.bbox[1]);
const meshSp = sSp.filter(i => i.type === 'mesh').sort((a, b) => diag(a) - diag(b));
const capSp = meshSp[0].name;                                                          // 隔舌处的封头
const byZ = meshSp.slice(1).sort((a, b) => a.center[2] - b.center[2]);
const throatSp = { '-1': byZ[1].name, 1: byZ[2].name };                                // 圆唇 + 喉部壁面
const outerSp = bh.joinSurfaces([byZ[0].name, byZ[3].name]);
const ridgeSp = {}, edgeSp = {}, capLip = {};
for (const s of SG) {
  ridgeSp[s] = curveNear(VSP, cyl(465.1, 175.6, s * 52.3));
  edgeSp[s] = bh.joinCurves([curveNear(VSP, [0, -R0, s * H]), curveNear(VSP, cyl(R0, 100, s * H))]);
  capLip[s] = curveNear(VSP, [441, 246.8, s * 26.3]);
}
const capEnd = curveNear(VSP, [442.47, 225.58, 0]);
const capArc = bh.joinCurves(SG.map(s => curveNear(VSP, [437.5, 283.1, s * 26.7])));
// 棱线按转角取点：从 θ=0 一端出发，角度连续地往负方向数
const ridgeAt = {}, ridgePts = {};
for (const s of SG) {
  const P = sample(ridgeSp[s], 4000);
  if (V.dist(P[0], [458.368, 0, s * 53.878]) > V.dist(P[P.length - 1], [458.368, 0, s * 53.878])) P.reverse();
  const ang = [0];
  ridgePts[s] = P;
  for (let k = 1; k < P.length; k++) {
    let d = (Math.atan2(P[k][1], P[k][0]) - Math.atan2(P[k - 1][1], P[k - 1][0])) / RAD;
    d -= 360 * Math.round(d / 360);
    ang.push(ang[k - 1] + d);
  }
  ridgeAt[s] = th => {
    const k = ang.findIndex(x => x <= th);
    if (k <= 0) return P[k < 0 ? P.length - 1 : 0].slice();
    return bh.closestOn(ridgeSp[s], V.lerp(P[k - 1], P[k], (th - ang[k - 1]) / (ang[k] - ang[k - 1]))).p;
  };
}
// 源面（y=0 截面）和它的轮廓：外圆弧、两段圆唇 + 喉部壁面、出口带的一条母线
const cutSp = sSp.find(i => i.type === 'plane').name;
const cutArc = bh.joinCurves(SG.map(s => curveNear(VSP, [600.9, 0, s * 123.7])));
const cutLip = {};
for (const s of SG) cutLip[s] = curveNear(VSP, [492.2, 0, s * 42.2]);
const cutStrip = curveNear(VSP, [R0, 0, 0]);
bh.print('螺旋段：外壁 ' + outerSp + '，喉部 ' + throatSp[-1] + ' ' + throatSp[1] + '，出口带 ' + stripSp + '，封头 ' + capSp + '，源面 ' + cutSp);

// ---------- 截面 ----------
// 每个截面：顶点 C K E（各有 z<0、z>0 两个）和 P M X，pn 是截面所在平面的法向
const TH = [];
for (let k = 1; k <= 31; k++) TH.push(-10 * k);
TH.push(-318);
const S = [];
// 圆唇最外点：在几个高度上各找一次壁面最近点，取离轴最远的
const lipTop = (surf, deg, s) => {
  let best = null;
  for (const z of [22, 24, 26, 28, 30]) { const q = bh.closestOn(surf, cyl(R0 + 25, deg, s * z)).p; if (!best || rad(q) > rad(best)) best = q; }
  return best;
};
const inside = sec => {
  const mp = V.sub(sec.P, sec.M), L = V.len(mp), aK = Math.max(...sec.K.map(k => V.dot(V.sub(k, sec.M), mp) / L));
  sec.X = V.add(sec.M, V.mul(mp, Math.max(XF, (aK + XGAP) / L)));
};
{
  // 源面：外圆弧上的 P 在外圆弧线上，K 在圆唇轮廓线上，C 是棱线的端点，E 是出口带的两个角
  const sec = { pn: [0, 1, 0] };
  sec.C = SG.map(s => ridgeAt[s](0));
  sec.P = bh.closestOn(cutArc, [900, 0, 0]).p;
  sec.K = SG.map(s => bh.closestOn(cutLip[s], lipTop(throatSp[s], 0, s)).p);
  sec.E = SG.map(s => cyl(R0, 0, s * H));
  sec.M = cyl(R0, 0, 0);
  inside(sec);
  S.push(sec);
}
TH.forEach(th => {
  const sec = { pn: cyl(1, th + 90, 0) };
  sec.C = SG.map(s => ridgeAt[s](th));
  // P：外壁和这个径向平面、z=0 平面的交点（外壁的半径沿周向在变，离远处一点最近的点不在这个径向平面内）
  let P = cyl(rad(bh.closestOn(outerSp, cyl(900, th, 0)).p), th, 0);
  for (let it = 0; it < 12; it++) { const q = bh.closestOn(outerSp, P).p; P = cyl(rad(q) / Math.cos(Math.atan2(q[1], q[0]) - th * RAD), th, 0); }
  sec.P = bh.closestOn(outerSp, P).p;
  sec.K = SG.map(s => lipTop(throatSp[s], th, s));
  sec.E = SG.map(s => cyl(R0, th, s * H));
  sec.M = cyl(R0, th, 0);
  inside(sec);
  S.push(sec);
});
// 螺旋段的尽头（封头）是一个几乎顺着流向的斜平面。最后一个径向截面和封头平面交于外壁外侧的一条竖线 PV，
// 中间再放 NF 个截面，绕这条竖线逐步转过去，最后几段就都是规整的扇形，不用一段从径向截面直接歪到封头上
const O = [442.473, 225.582, 0], apex = [433.625, 313.454, 0], u = V.norm(V.sub(apex, O)), NF = 3;
{
  const th = TH[TH.length - 1] * RAD, rd = [Math.cos(th), Math.sin(th), 0];
  const PV = V.add(O, V.mul(u, (O[0] * rd[1] - rd[0] * O[1]) / (rd[0] * u[1] - u[0] * rd[1]))), A0 = rad(PV);
  const p0 = th + Math.PI, p1 = Math.atan2(-u[1], -u[0]), dp = p1 - p0 - 2 * Math.PI * Math.round((p1 - p0) / 2 / Math.PI);
  for (let f = 1; f <= NF; f++) {
    const phi = p0 + dp * f / (NF + 1), d = [Math.cos(phi), Math.sin(phi), 0], nrm = [-d[1], d[0], 0];
    const flat = p => V.sub(p, V.mul(nrm, V.dot(V.sub(p, PV), nrm)));                  // 落到截面所在平面上
    const onP = x => p => { for (let it = 0; it < 8; it++) p = bh.closestOn(x, flat(p)).p; return p; };
    const sec = { pn: nrm, to3: (a, b) => V.add(V.add(PV, V.mul(d, A0 - a)), [0, 0, b]) };
    const atR = r => { let lo = A0 - 150, hi = A0; for (let it = 0; it < 50; it++) { const m = (lo + hi) / 2; if (rad(sec.to3(m, 0)) < r) lo = m; else hi = m; } return sec.to3((lo + hi) / 2, 0); };
    // 棱线和这个平面的交点（离 PV 最近的那个）
    const ridge = {};
    for (const s of SG) {
      const P = ridgePts[s], h = p => V.dot(V.sub(p, PV), nrm);
      let best = null;
      for (let k = 1; k < P.length; k++) if (h(P[k - 1]) * h(P[k]) <= 0) {
        const q = V.lerp(P[k - 1], P[k], h(P[k - 1]) / ((h(P[k - 1]) - h(P[k])) || 1));
        if (!best || V.dist(q, PV) < V.dist(best, PV)) best = q;
      }
      ridge[s] = onP(ridgeSp[s])(best);
    }
    sec.C = SG.map(s => ridge[s]);
    sec.P = onP(outerSp)(sec.to3(A0 - 30, 0));
    const e0 = atR(R0), k0 = atR(505.4), deg = Math.atan2(k0[1], k0[0]) / RAD;
    sec.K = SG.map(s => onP(throatSp[s])(lipTop(throatSp[s], deg, s)));
    sec.E = SG.map(s => [e0[0], e0[1], s * H]);
    sec.M = e0;
    inside(sec);
    S.push(sec);
  }
}
{
  // 封头：顶点放在它的轮廓线上
  const sec = { pn: V.norm(V.cross(u, [0, 0, 1])) };
  sec.E = SG.map(s => [O[0], O[1], s * H]);
  sec.K = SG.map(s => bh.closestOn(capLip[s], [441, 246.8, s * 26.3]).p);
  sec.C = SG.map(s => bh.pos(bh.pointAt([441.52, 240.721, s * 34.199])));
  sec.P = bh.closestOn(capArc, V.add(O, V.mul(u, 200))).p;
  sec.M = O.slice();
  inside(sec);
  sec.X = on(capSp)(sec.X);
  S.push(sec);
}
const n = S.length - 1;
bh.print('截面 ' + S.length + ' 个：源面 1，每 10° 一个共 ' + TH.length + ' 个，转向封头的 ' + NF + ' 个，封头 1');

// ---------- 一串块：先在抽象坐标里建 2×2×n 的格子，再把每个截面的顶点搬到位 ----------
// 抽象坐标：x 从出口带(0)到外圆弧(2)，y 从下侧(0)到上侧(2)，z 沿流向
bh.block([0, 0, 0], [2, 2, n]);
bh.splitAt(bh.edgeAt([0.5, 0, 0]), [1, 0, 0]);
bh.splitAt(bh.edgeAt([0, 0.5, 0]), [0, 1, 0]);
for (let j = 1; j < n; j++) bh.splitAt(bh.edgeAt([0, 0, j]), [0, 0, j]);
bh.setGroup(bh.blocks(), 'caseoutlet');
const PAIR = { E: 0, K: 1, C: 2 }, ONE = { M: 0, X: 1, P: 2 };
const G = S.map((sec, j) => {
  const o = {};
  for (const k in PAIR) o[k] = [bh.vertexAt([PAIR[k], 0, j]), bh.vertexAt([PAIR[k], 2, j])];
  for (const k in ONE) o[k] = bh.vertexAt([ONE[k], 1, j]);
  return o;
});
S.forEach((sec, j) => {
  const names = [], pts = [];
  for (const k in PAIR) for (const i of [0, 1]) { names.push(G[j][k][i]); pts.push(sec[k][i]); }
  for (const k in ONE) { names.push(G[j][k]); pts.push(sec[k]); }
  bh.moveVertices(names, pts);
});

// ---------- 关联 ----------
const g = (j, k, i) => i == null ? G[j][k] : G[j][k][i], e = (a, b) => bh.edgeBetween(a, b);
const F = vs => 'F' + vs.map(v => +v.slice(1)).sort((a, b) => a - b).join('-');
const slab = (j, a, b) => F([g(j, ...a), g(j, ...b), g(j + 1, ...b), g(j + 1, ...a)]);
const secFaces = j => [[['C', 1], ['K', 1], ['X'], ['P']], [['K', 1], ['E', 1], ['M'], ['X']], [['X'], ['M'], ['E', 0], ['K', 0]], [['P'], ['X'], ['K', 0], ['C', 0]]].map(q => F(q.map(a => g(j, ...a))));
// 线：源面和封头的轮廓、出口带的两条边、棱线
const outline = (j, lip, arc, strip) => {
  for (const i of [0, 1]) {
    bh.associate([g(j, 'K', i), e(g(j, 'E', i), g(j, 'K', i)), e(g(j, 'K', i), g(j, 'C', i))], lip[SG[i]], false);
    bh.associate([e(g(j, 'C', i), g(j, 'P'))], arc, false);
    bh.associate([e(g(j, 'E', i), g(j, 'M'))], strip, false);
  }
  bh.associate([g(j, 'P')], arc, false);
  bh.associate([g(j, 'M')], strip, false);
};
outline(0, cutLip, cutArc, cutStrip);
outline(n, capLip, capArc, capEnd);
for (const i of [0, 1]) {
  const s = SG[i], esp = [], rsp = [];
  for (let j = 0; j < n; j++) { esp.push(e(g(j, 'E', i), g(j + 1, 'E', i))); rsp.push(e(g(j, 'C', i), g(j + 1, 'C', i))); }
  bh.associate(esp, edgeSp[s], false);
  bh.associate(rsp, ridgeSp[s], false);
}
// 面：外壁、上下喉部（圆唇 + 喉部壁面）、出口带、源面、封头各贴各的
const fOut = [], fTh = { '-1': [], 1: [] }, fStripSp = [];
for (let j = 0; j < n; j++) {
  for (const i of [0, 1]) {
    fOut.push(slab(j, ['C', i], ['P']));
    fTh[SG[i]].push(slab(j, ['K', i], ['C', i]), slab(j, ['E', i], ['K', i]));
    fStripSp.push(slab(j, ['E', i], ['M']));
  }
}
bh.associate(fOut, outerSp, false);
for (const s of SG) bh.associate(fTh[s], throatSp[s], false);
bh.associate(fStripSp, stripSp, false);
bh.associate(secFaces(0), cutSp, false);
bh.associate(secFaces(n), capSp, false);
// 外圆弧上的边 C-P 一条就跨了一百多度：形状取截面所在平面（过两端、含 Z 方向）和外壁的交线，节点按这条线的弧长分布
{
  const arcs = [];
  for (let j = 1; j < n; j++) for (const i of [0, 1]) arcs.push(e(g(j, 'C', i), g(j, 'P')));
  bh.setEdgeShape(arcs, 'section', { normal: [0, 0, 1] });
}

// K-X：壁面正交。法向取圆唇在 K 处的法向落到截面平面内的方向（也就是截面轮廓线在 K 处的法向）
{
  for (let j = 0; j <= n; j++) for (const i of [0, 1]) {
    const K = S[j].K[i], q = V.add(K, V.mul(V.norm([K[0], K[1], 0]), 2)), pn = S[j].pn;
    let nk = V.norm(V.sub(q, bh.closestOn(throatSp[SG[i]], q).p));
    nk = V.norm(V.sub(nk, V.mul(pn, V.dot(nk, pn))));
    bh.setEdgeShape([e(g(j, 'K', i), g(j, 'X'))], 'ortho', { from: g(j, 'K', i), depth: DEPTH, normal: nk });
  }
}

// ---------- 离散 ----------
bh.setSize(SIZE);
for (const i of [0, 1]) bh.setN(e(g(0, 'C', i), g(0, 'P')), NV);
bh.setN(e(g(0, 'K', 1), g(0, 'C', 1)), NW);
bh.setN(e(g(0, 'E', 1), g(0, 'K', 1)), NLIP);
// 贴内侧壁面加密：上下两侧各从壁面一端（C、K、E）起算
bh.setLaw([0, 1].map(i => e(g(0, 'C', i), g(0, 'P'))), { type: 'geo', s1: H1 }, { parallel: true, from: [0, 1].map(i => g(0, 'C', i)) });
// 贴外壁加密：从外壁一端（C、P）起算
bh.setLaw([e(g(0, 'P'), g(0, 'X'))], { type: 'geo', s1: H1 }, { parallel: true, from: g(0, 'P') });

const m = bh.mesh();
const dev = bh.surfaceDeviation();
bh.print('块 ' + bh.counts().blocks + '，六面体 ' + m.hexa + '，节点 ' + m.nodes + '，最小质量 ' + m.qmin.toFixed(3) + '，平均 ' + m.qavg.toFixed(3) + '，负体积 ' + m.negative);
bh.print('边界节点到关联几何面的最大距离 ' + dev.max.toExponential(2) + ' mm（' + dev.nodes + ' 个节点）');
{
  // 各条边实际算出的公比
  const ratio = lg => { let lo = 0.25, hi = 4; for (let it = 0; it < 60; it++) { const r = (lo + hi) / 2; if ((Math.pow(r, NV) - 1) / (r - 1) > lg) hi = r; else lo = r; } return lo; };
  const range = list => {
    const rng = {};
    for (const [k, a, b, one] of list) {
      let lo = Infinity, hi = 0;
      for (let j = 0; j <= n; j++) for (const i of one ? [null] : [0, 1]) {
        const L = bh.edgeLength(one ? e(g(j, a), g(j, b)) : e(g(j, a, i), b === 'K' ? g(j, b, i) : g(j, b))), r = ratio(L / H1);
        lo = Math.min(lo, r); hi = Math.max(hi, r);
      }
      rng[k] = lo.toFixed(3) + ' ~ ' + hi.toFixed(3);
    }
    return Object.keys(rng).map(k => k + ' ' + rng[k]).join('，');
  };
  bh.print('内侧壁面法向 ' + NV + ' 段（' + (NV + 1) + ' 个节点），第一层 ' + H1 + ' mm，公比：' + range([['C-P（外圆弧）', 'C', 'P'], ['K-X', 'K', 'X'], ['E-M（出口带）', 'E', 'M']]));
  bh.print('外壁法向 ' + NW + ' 段（' + (NW + 1) + ' 个节点），第一层 ' + H1 + ' mm，公比：' + range([['C-K（喉部壁面）', 'C', 'K'], ['P-X', 'P', 'X', true]]));
}
bh.exportBDF('caseoutlet.bdf');
bh.assert(m.negative === 0, '没有负体积单元');
bh.assert(m.qmin > 0.05, '最小质量 > 0.05');
bh.assert(dev.max < 0.05, '边界节点在几何面上（偏差 < 0.05 mm）');
