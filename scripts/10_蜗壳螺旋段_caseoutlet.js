// 蜗壳螺旋段（caseoutlet.STEP），单位 mm：脚本 07 里螺旋段那一段单独拿出来，截面、分块和参数都和 07 相同。
// 流向：y=0 截面（源面，在整机里接进口管）→ 绕 Z 轴顺时针转 333° → 隔舌处的封头。
// 出口是 r=496.658、高 35.4 的圆柱带（通向固定导叶），沿整个螺旋段都有。
// 截面形状：一个圆，靠轴一侧被"座环"顶进来一块：出口带 E-E，两边各有一圈 R≈9.5 的圆唇（K 是唇的最外点），再经喉部壁面到
// 与外圆弧相交的棱线 C（进口处夹角约 80°，到隔舌处只剩 30°）。每个截面放 12 个壁面顶点和 2 个内部顶点 X，分成 7 个块：
//        C+ ──── Q+ ──── D+
//        │   T1   │   T2   │
//   E+ ─ K+ ──── X+ ──── R+          S 贴着出口带，上下两面是圆唇的下半圈
//   │ S  │   M1   │   M2   │          外圆弧被 C Q D R 分成 7 段，每段不超过 45°
//   E- ─ K- ──── X- ──── R-
//        │   B1   │   B2   │
//        C- ──── Q- ──── D-
// 沿流向排成一串（源面，每 10° 一个截面，最后几个截面逐步转到封头的斜面上），再整体做一次 O 型切分；源面、出口带、封头不包边。
// O 型层只有一圈，内圈在外圆弧上是直线，厚度随截面大小变，在棱线的尖角里收窄。
// 源面和脚本 09（进口管）的 y=0 截面拓扑一致：同样的 7 块加一圈 O 型（17 个面），顶点按同样的规则放在同一圈轮廓线上，
// 各条边的段数取 09 那个截面上的值（见“离散”一节的 SRC），所以两边在这个面上是同样的 结构网格。
bh.reset();
await bh.importStep('caseoutlet.STEP', { deflection: 0.0001 });
const R0 = 496.658, H = 17.7, RAD = Math.PI / 180, SG = [-1, 1];
const SIZE = 18;                                                                       // 网格尺寸
// O 型层只有一圈：NL 层，第一层 H1，增长率 RATIO，名义总厚 TBL≈17.8（壁面函数的配置：水、进口流速约 5 m/s 时 y+≈60）。
// 内圈在外圆弧上是直线（芯部的块在角点处要有明显的角），所以层厚沿壁面有变化：顶点处是名义厚度，两个顶点之间的弧上厚出一个弓高；
// 截面小或夹角尖、放不下的地方整体变薄，层数不变。
// 内圈顶点离壁面的距离分两步算：先走 T1（紧贴壁面的那一段），再走 TB；出口带上（两圈圆唇之间只有 35.4 高）第二步只给 TBE
const NL = 14, RATIO = 1.2, H1 = 0.3, TBL = H1 * (Math.pow(RATIO, NL) - 1) / (RATIO - 1);
const T1 = 0.44 * TBL, TB = TBL - T1, TBE = 3.5;
const LF = [0.35, 0.5], TWEAK = 0.5;                                                  // 棱线处辐条两步长度的上限：到相邻顶点距离的比例；螺旋段第二步偏向外圆弧一侧的权重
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
// 每个截面：顶点 E K C Q D R X（各有 z<0、z>0 两个），截面内的二维坐标 (a 向外, b 沿 z)，外圆弧的圆心 a0、半径 rho，
// walls(s) = 棱线两侧的几何（外壁, 喉部一侧）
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
// 外圆弧上的 R D Q：按 C 的圆心角等分；X 在 K-R 连线上靠 K 一侧，略偏向 Q
const arcPoints = (sec, C, put) => {
  const c = sec.to2(C(1)), phiC = Math.atan2(Math.abs(c[1]), c[0] - sec.a0), phiR = 0.14 * phiC, step = (phiC - phiR) / 3;
  const at = (phi, s) => put(sec.to3(sec.a0 + sec.rho * Math.cos(phi), s * sec.rho * Math.sin(phi)));
  sec.C = SG.map(C); sec.R = SG.map(s => at(phiR, s)); sec.D = SG.map(s => at(phiR + step, s)); sec.Q = SG.map(s => at(phiR + 2 * step, s));
};
const inside = sec => { sec.X = [0, 1].map(i => V.lerp(V.lerp(sec.K[i], sec.R[i], 0.36), sec.Q[i], 0.12)); };
{
  // 源面：和脚本 09 的 y=0 截面同样的规则（外圆弧上的顶点在外圆弧线上，K 在圆唇轮廓线上，C 是棱线的端点，E 是出口带的两个角）
  const sec = { to3: (a, b) => [a, 0, b], to2: p => [p[0], p[2]], walls: s => [cutArc, cutLip[s]] };
  const ao = bh.closestOn(cutArc, [900, 0, 0]).p[0], c = ridgeAt[1](0);
  sec.a0 = (ao * ao - c[0] * c[0] - c[2] * c[2]) / (2 * (ao - c[0])); sec.rho = ao - sec.a0;
  arcPoints(sec, s => ridgeAt[s](0), on(cutArc));
  sec.K = SG.map(s => bh.closestOn(cutLip[s], lipTop(throatSp[s], 0, s)).p);
  sec.E = SG.map(s => cyl(R0, 0, s * H));
  inside(sec);
  S.push(sec);
}
TH.forEach(th => {
  const sec = { to3: (a, b) => cyl(a, th, b), to2: p => [rad(p), p[2]], walls: s => [outerSp, throatSp[s]] };
  const ao = rad(bh.closestOn(outerSp, cyl(900, th, 0)).p), c = sec.to2(ridgeAt[1](th));
  sec.a0 = (ao * ao - c[0] * c[0] - c[1] * c[1]) / (2 * (ao - c[0])); sec.rho = ao - sec.a0;
  arcPoints(sec, s => ridgeAt[s](th), on(outerSp));
  sec.K = SG.map(s => lipTop(throatSp[s], th, s));
  sec.E = SG.map(s => cyl(R0, th, s * H));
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
    const sec = { to3: (a, b) => V.add(V.add(PV, V.mul(d, A0 - a)), [0, 0, b]), to2: p => [A0 - V.dot(V.sub(p, PV), d), p[2]], walls: s => [outerSp, throatSp[s]] };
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
    const ao = sec.to2(onP(outerSp)(sec.to3(A0 - 30, 0)))[0], c = sec.to2(ridge[1]);
    sec.a0 = (ao * ao - c[0] * c[0] - c[1] * c[1]) / (2 * (ao - c[0])); sec.rho = ao - sec.a0;
    arcPoints(sec, s => ridge[s], onP(outerSp));
    const e0 = atR(R0), k0 = atR(505.4), deg = Math.atan2(k0[1], k0[0]) / RAD;
    sec.K = SG.map(s => onP(throatSp[s])(lipTop(throatSp[s], deg, s)));
    sec.E = SG.map(s => [e0[0], e0[1], s * H]);
    inside(sec);
    S.push(sec);
  }
}
{
  // 封头：顶点放在它的轮廓线上
  const sec = { to3: (a, b) => V.add(V.add(O, V.mul(u, a)), [0, 0, b]), to2: p => [V.dot(V.sub(p, O), u), p[2]], a0: 28, rho: 34, walls: s => [capArc, capLip[s]] };
  sec.E = SG.map(s => [O[0], O[1], s * H]);
  sec.K = SG.map(s => bh.closestOn(capLip[s], [441, 246.8, s * 26.3]).p);
  sec.C = SG.map(s => bh.pos(bh.pointAt([441.52, 240.721, s * 34.199])));
  sec.R = SG.map(s => bh.closestOn(capArc, sec.to3(86.5, s * 8)).p);
  sec.D = SG.map(s => bh.closestOn(capArc, sec.to3(66, s * 24)).p);
  sec.Q = SG.map(s => bh.closestOn(capArc, sec.to3(31, s * 34)).p);
  inside(sec);
  sec.X = sec.X.map(on(capSp));
  S.push(sec);
}
const n = S.length - 1;
bh.print('截面 ' + S.length + ' 个：源面 1，每 10° 一个共 ' + TH.length + ' 个，转向封头的 ' + NF + ' 个，封头 1');

// ---------- 一串块：先在抽象坐标里建 3×3×n 的格子，删掉用不到的，再把每个截面的顶点搬到位 ----------
bh.block([0, 0, 0], [3, 3, n]);
for (const x of [1, 2]) bh.splitAt(bh.edgeAt([x - 0.5, 0, 0]), [x, 0, 0]);
for (const y of [1, 2]) bh.splitAt(bh.edgeAt([0, y - 0.5, 0]), [0, y, 0]);
for (let j = 1; j < n; j++) bh.splitAt(bh.edgeAt([0, 0, j]), [0, 0, j]);
bh.deleteBlocks(bh.blocks(c => c[0] < 1 && (c[1] < 1 || c[1] > 2)));
bh.setGroup(bh.blocks(), 'caseoutlet');
const GRID = { E: [0, 1, 2], K: [1, 1, 2], C: [1, 0, 3], X: [2, 1, 2], Q: [2, 0, 3], R: [3, 1, 2], D: [3, 0, 3] }, KEYS = Object.keys(GRID);
const G = S.map((sec, j) => Object.fromEntries(KEYS.filter(k => sec[k]).map(k => [k, [bh.vertexAt([GRID[k][0], GRID[k][1], j]), bh.vertexAt([GRID[k][0], GRID[k][2], j])]])));
S.forEach((sec, j) => {
  const names = [], pts = [];
  for (const k of KEYS) if (sec[k]) for (const i of [0, 1]) { names.push(G[j][k][i]); pts.push(sec[k][i]); }
  bh.moveVertices(names, pts);
});

// ---------- 关联 ----------
const g = (j, k, i) => G[j][k][i], e = (a, b) => bh.edgeBetween(a, b);
const F = vs => 'F' + vs.map(v => +v.slice(1)).sort((a, b) => a - b).join('-');
const slab = (j, k1, i1, k2, i2) => F([g(j, k1, i1), g(j, k2, i2), g(j + 1, k2, i2), g(j + 1, k1, i1)]);
const quad = (j, q) => F(q.map(([k, i]) => g(j, k, i)));
const secFaces = (j, get = g) => [[['K', 1], ['C', 1], ['Q', 1], ['X', 1]], [['X', 1], ['Q', 1], ['D', 1], ['R', 1]], [['K', 0], ['K', 1], ['X', 1], ['X', 0]], [['X', 0], ['X', 1], ['R', 1], ['R', 0]],
  [['C', 0], ['K', 0], ['X', 0], ['Q', 0]], [['Q', 0], ['X', 0], ['R', 0], ['D', 0]]].concat(G[j].E ? [[['E', 0], ['E', 1], ['K', 1], ['K', 0]]] : []).map(q => F(q.map(([k, i]) => get(j, k, i))));
const ARC = [['C', 0], ['Q', 0], ['D', 0], ['R', 0], ['R', 1], ['D', 1], ['Q', 1], ['C', 1]];   // 外圆弧上的一串顶点
const arcEdges = j => ARC.slice(1).map(([k, i], q) => e(g(j, ARC[q][0], ARC[q][1]), g(j, k, i)));
// 线：源面和封头的轮廓、出口带的两条边、棱线
const outline = (j, lip, arc, strip) => {
  for (const i of [0, 1]) bh.associate([g(j, 'K', i), e(g(j, 'E', i), g(j, 'K', i)), e(g(j, 'K', i), g(j, 'C', i))], lip[SG[i]], false);
  bh.associate(ARC.slice(1, -1).map(([k, i]) => g(j, k, i)).concat(arcEdges(j)), arc, false);
  bh.associate(e(g(j, 'E', 0), g(j, 'E', 1)), strip, false);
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
  fOut.push(...ARC.slice(1).map(([k, i], q) => slab(j, ARC[q][0], ARC[q][1], k, i)));
  for (const i of [0, 1]) fTh[SG[i]].push(slab(j, 'K', i, 'C', i), slab(j, 'E', i, 'K', i));
  fStripSp.push(slab(j, 'E', 0, 'E', 1));
}
bh.associate(fOut, outerSp, false);
for (const s of SG) bh.associate(fTh[s], throatSp[s], false);
bh.associate(fStripSp, stripSp, false);
bh.associate(secFaces(0), cutSp, false);
bh.associate(secFaces(n), capSp, false);

// ---------- O 型切分（一圈）：源面、出口带、封头不包边 ----------
const nbr = () => {
  const m = {};
  for (const x of bh.edges()) { const [a, b] = x.slice(1).split('-').map(t => 'N' + t); (m[a] = m[a] || new Set()).add(b); (m[b] = m[b] || new Set()).add(a); }
  return m;
};
// 切一次，返回"顶点 → 它的内圈顶点"
const split = (blocks, keep, nl) => {
  const before = nbr();
  bh.ogrid(blocks, keep, 0.7, nl);
  const after = nbr();
  return v => [...after[v]].find(x => !before[v].has(x));
};
const in1 = split(bh.blocks(), secFaces(0).concat(fStripSp, secFaces(n)), NL);
const g1 = (j, k, i) => k === 'X' ? g(j, k, i) : in1(g(j, k, i));
// 内圈顶点按截面重新摆，离壁面 t+tb（先走 t，再走 tb，每个顶点给出这两步的位置，用第二步的）。外圆弧上的往圆心走；出口带上的留在出口带上；
// 圆唇最外点沿径向走；棱线上的沿两侧壁面的角平分线走，夹角钝的走满（t/sin），夹角尖的只走一小段，在尖角里收窄
const thick = { min: Infinity, max: 0, ridge: Infinity, full: 0 };
S.forEach((sec, j) => {
  const dKQ = Math.min(V.dist(sec.K[0], sec.Q[0]), V.dist(sec.K[1], sec.Q[1])), gap = 0.3 * dKQ;     // 圆唇到外圆弧之间要留出芯部
  const t = Math.min(T1, gap), tk = Math.min(T1, 0.25 * sec.rho, gap), tb = Math.max(0.3 * t, Math.min(TB, 0.42 * dKQ - t));
  const c3 = sec.to3(sec.a0, 0), names = [], pts = [], P = {}, P1 = {};
  const put = (k, i, p) => { names.push(g1(j, k, i)); pts.push(p[1]); P[k + i] = p[1]; P1[k + i] = p[0]; };
  for (const i of [0, 1]) {
    // 棱线上的内圈顶点：沿两侧壁面方向的角平分线走。壁面方向取"到壁面上离棱线 Lmax 远处的弦"，和辐条的长度同一个尺度
    //（两侧壁面在棱线附近都是弯的，取太近的切向会让辐条贴到其中一侧壁面上）
    const C3 = sec.C[i], [w1, w2] = sec.walls(SG[i]), dq = V.dist(C3, sec.Q[i]), dk = V.dist(C3, sec.K[i]), Lmax = LF[0] * Math.min(dq, dk);
    const t1 = V.norm(V.sub(bh.closestOn(w1, V.add(C3, V.mul(V.norm(V.sub(sec.Q[i], C3)), Lmax))).p, C3));
    const t2 = V.norm(V.sub(bh.closestOn(w2, V.add(C3, V.mul(V.norm(V.sub(sec.K[i], C3)), Lmax))).p, C3));
    const sum = V.add(t1, t2), half = Math.acos(Math.max(-1, Math.min(1, V.dot(t1, t2)))) / 2 / RAD;
    const dir = V.len(sum) > 0.6 ? V.norm(sum) : V.norm(V.sub(c3, C3));
    const L = [Math.min(t / Math.sin(half * RAD), Lmax), Math.min((t + tb) / Math.sin(half * RAD), LF[1] * Math.min(dq, dk))];
    L[1] = Math.max(L[1], 1.3 * L[0]);
    const iC = () => L.map(l => V.add(C3, V.mul(dir, l)));
    thick.ridge = Math.min(thick.ridge, L[1] * Math.sin(half * RAD));
    // 夹角尖的地方，相邻的 Q、K 处也要薄一些：内圈顶点必须留在辐条（延长线）靠各自壁面的一侧，
    // 否则在棱线处翻折。hit = 从壁面顶点沿它的内法向走多远会碰到辐条延长线
    const c2 = sec.to2(C3), i2 = sec.to2(iC()[0]), d2 = [i2[0] - c2[0], i2[1] - c2[1]], x2 = (p, q) => p[0] * q[1] - p[1] * q[0];
    const hit = (w, n) => { const den = x2(n, d2), sv = x2([c2[0] - w[0], c2[1] - w[1]], d2) / den, u = x2([c2[0] - w[0], c2[1] - w[1]], n) / den; return Math.abs(den) > 1e-9 && sv > 0 && u > 0 ? sv : Infinity; };
    const two = (d, h) => { const a = Math.min(d[0], 0.6 * h); return [a, Math.max(1.3 * a, Math.min(d[1], 0.85 * h))]; };
    for (const k of ['R', 'D']) put(k, i, [t, t + tb].map(d => V.add(sec[k][i], V.mul(V.norm(V.sub(c3, sec[k][i])), d))));
    const q2 = sec.to2(sec.Q[i]), nq = V.norm(V.sub(c3, sec.Q[i])), nq3 = sec.to2(V.add(sec.Q[i], nq)), K = sec.to2(sec.K[i]);
    put('Q', i, two([t, t + tb], hit(q2, [nq3[0] - q2[0], nq3[1] - q2[1]])).map(d => V.add(sec.Q[i], V.mul(nq, d))));
    const dK = sec.E ? [tk, tk + Math.min(tb, 0.25 * sec.rho)] : [t, t + tb];
    put('K', i, two(dK, hit(K, [1, 0])).map(d => sec.to3(K[0] + d, K[1])));
    // 棱线上的第二步（源面除外，它和脚本 09 的 y=0 截面用同样的规则）：从第一步的位置出发，朝“第一步的 Q 点方向”和喉部壁面方向的平分线走（棱线两侧壁面弯得不一样，
    // 直接沿原来的辐条延长会让内圈的一侧压扁）
    const pC = iC();
    if (j > 0) {
      const b = V.add(V.mul(V.norm(V.sub(P1['Q' + i], pC[0])), TWEAK), t2);
      if (V.len(b) > 0.3) pC[1] = V.add(pC[0], V.mul(V.norm(b), L[1] - L[0]));
    }
    put('C', i, pC);
    if (sec.E) put('E', i, [T1, T1 + Math.min(TBE, tb)].map(d => [sec.E[i][0], sec.E[i][1], SG[i] * (H - d)]));
  }
  // 内部顶点 X 跟着内圈摆：从 K 往 R 方向走 0.4（不超过 K-Q 距离的 1.2 倍），高度走 0.3
  for (const i of [0, 1]) { names.push(g(j, 'X', i)); const k2 = sec.to2(P['K' + i]), r2 = sec.to2(P['R' + i]); pts.push(sec.to3(k2[0] + Math.min(0.4 * (r2[0] - k2[0]), 1.2 * V.dist(P['K' + i], P['Q' + i])), k2[1] + 0.3 * (r2[1] - k2[1]))); }
  thick.min = Math.min(thick.min, t + tb); thick.max = Math.max(thick.max, t + tb); if (t + tb > TBL - 1e-9) thick.full++;
  bh.moveVertices(names, pts, true);
});
// 内圈的边也关联到壁面上：边的两端不在面上时，边沿着面走并保持两端各自的偏移量。只处理绕圆唇的两段、棱线两侧的两段、
// 沿流向的各段（否则直线会切进圆唇、在棱线处翻折），外圆弧上其余各段保持直线（芯部的块在 D 处要留一个明显的角）
{
  const ie = (j, k1, i1, k2, i2, jj) => e(g1(j, k1, i1), g1(jj == null ? j : jj, k2, i2));
  const tgt = {}, add = (x, ed) => { (tgt[x] = tgt[x] || []).push(ed); };
  for (let j = 0; j < n; j++) {
    if (j > 0) {                                                                     // 源面和封头另外处理
      ARC.slice(1).forEach(([k, i], q) => { if (k === 'C' || ARC[q][0] === 'C') add(outerSp, ie(j, ARC[q][0], ARC[q][1], k, i)); });
      for (const i of [0, 1]) add(throatSp[SG[i]], ie(j, 'K', i, 'C', i), ie(j, 'E', i, 'K', i));
    }
    // 沿流向
    for (const i of [0, 1]) {
      for (const k of ['C', 'Q', 'D', 'R']) add(outerSp, ie(j, k, i, k, i, j + 1));
      add(throatSp[SG[i]], ie(j, 'K', i, 'K', i, j + 1));
    }
  }
  for (const x in tgt) bh.associate(tgt[x], x, false);
  // 源面和封头不包边，它们上面绕圆唇的内圈边是平面上的直线，会切进圆唇的轮廓：关联到圆唇的轮廓线上（同样保持两端的偏移量）。
  // 两端的顶点仍然算这两个面上的
  for (const i of [0, 1]) {
    bh.associate([ie(0, 'E', i, 'K', i), ie(0, 'K', i, 'C', i)], cutLip[SG[i]], false);
    bh.associate([ie(n, 'E', i, 'K', i), ie(n, 'K', i, 'C', i)], capLip[SG[i]], false);
  }
  const ends = { [cutSp]: [], [capSp]: [] }, loose = [];
  for (const k of ['E', 'K', 'C', 'Q', 'D', 'R']) for (const i of [0, 1]) { ends[cutSp].push(g1(0, k, i)); ends[capSp].push(g1(n, k, i)); }
  for (const x in ends) bh.associate(ends[x], x, false);
  // 其余截面上的内圈顶点本身不在这些面上，去掉它们被顺带加上的关联
  for (let j = 1; j < n; j++) for (const k of ['K', 'C', 'Q', 'D', 'R']) for (const i of [0, 1]) loose.push(g1(j, k, i));
  bh.unassociate(loose);
}

// ---------- 离散 ----------
bh.setSize(SIZE);
// 源面上各条边的段数取脚本 09（进口管）y=0 截面上的值，两边的面网格才是同样的 i×j：
// 圆唇上半圈连同喉部壁面 K-C 6 段（R≈9.5 的圆角，按 SIZE 只会分到 1 ~ 3 段），下半圈 E-K 1 段，
// 外圆弧 C-Q 5、Q-D 5、D-R 6（和 K-C 是同一层）、R-R 3（和出口带 E-E 是同一层）。这些段数沿整个螺旋段不变
const SRC = { EK: 1, KC: 6, CQ: 5, QD: 5, RR: 3 };
for (const i of [0, 1]) {
  bh.setN(e(g(0, 'E', i), g(0, 'K', i)), SRC.EK);
  bh.setN(e(g(0, 'K', i), g(0, 'C', i)), SRC.KC);
  bh.setN(e(g(0, 'C', i), g(0, 'Q', i)), SRC.CQ);
  bh.setN(e(g(0, 'Q', i), g(0, 'D', i)), SRC.QD);
}
bh.setN(e(g(0, 'R', 0), g(0, 'R', 1)), SRC.RR);
const v0 = g(0, 'D', 1), v1 = in1(v0);
bh.setN(e(v0, v1), NL);
bh.setLaw(e(v0, v1), { type: 'geo', r: RATIO }, { parallel: true, from: v0 });

const m = bh.mesh();
const dev = bh.surfaceDeviation();
bh.print('块 ' + bh.counts().blocks + '，六面体 ' + m.hexa + '，节点 ' + m.nodes + '，最小质量 ' + m.qmin.toFixed(3) + '，平均 ' + m.qavg.toFixed(3) + '，负体积 ' + m.negative);
bh.print('边界节点到关联几何面的最大距离 ' + dev.max.toExponential(2) + ' mm（' + dev.nodes + ' 个节点）');
{
  const h = x => (x * H1 / TBL).toFixed(2);
  bh.print('O 型层一圈，' + NL + ' 层，增长率 ' + RATIO + '：顶点处厚 ' + thick.min.toFixed(1) + ' ~ ' + thick.max.toFixed(1) + ' mm（' + thick.full + ' / ' + S.length + ' 个截面是满厚），第一层 ' + h(thick.min) + ' ~ ' + h(thick.max) + ' mm；棱线尖角里最薄 ' + thick.ridge.toFixed(1) + ' mm，第一层 ' + h(thick.ridge) + ' mm');
}
bh.exportBDF('caseoutlet.bdf');
bh.assert(m.negative === 0, '没有负体积单元');
bh.assert(m.qmin > 0.05, '最小质量 > 0.05');
bh.assert(dev.max < 0.05, '边界节点在几何面上（偏差 < 0.05 mm）');
