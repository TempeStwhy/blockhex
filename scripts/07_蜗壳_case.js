// 蜗壳（caseinlet.STEP 进口管 + caseoutlet.STEP 螺旋段），单位 mm，两个零件在 y=0 平面对接，这里连成一个共节点的整体网格。
// 流向：圆形进口（y=600，r=127.5）→ 进口管沿 -y → y=0 → 螺旋段绕 Z 轴顺时针转 333° → 隔舌处的封头。
// 出口是 r=496.658、高 35.4 的圆柱带（通向固定导叶），沿整个螺旋段和进口管的前 21.7° 都有。
// 截面形状：一个圆，靠轴一侧被"座环"顶进来一块：出口带 E-E，两边各有一圈 R≈9.5 的圆唇（K 是唇的最外点），再经喉部壁面到
// 与外圆弧相交的棱线 C（进口处夹角约 80°，到隔舌处只剩 30°）。每个截面放 12 个壁面顶点和 2 个内部顶点 X，分成 7 个块：
//        C+ ──── Q+ ──── D+
//        │   T1   │   T2   │
//   E+ ─ K+ ──── X+ ──── R+          S 只在有出口带的截面上（贴着出口带，上下两面是圆唇的下半圈）
//   │ S  │   M1   │   M2   │          外圆弧被 C Q D R 分成 7 段，每段不超过 45°
//   E- ─ K- ──── X- ──── R-
//        │   B1   │   B2   │
//        C- ──── Q- ──── D-
// 沿流向排成一串（进口管 12 个截面，螺旋段每 10° 一个，最后几个截面逐步转到封头的斜面上），再整体做一次 O 型切分；
// 进口圆面、出口带、封头不包边。O 型层只有一圈，内圈在外圆弧上是直线，把圆形过渡到芯部的多边形，厚度随截面大小变，在棱线的尖角里收窄。
// 进口管的分区（参照 ICEM 里这一段的分块）：
//   · 舌尖上游的圆管段截面上没有特征，合并成 1 个芯块加 4 个 O 型块，到舌尖截面再分成 6 + 10 块；
//   · 隔舌面单独分出来：它和圆管的交线是一条绕过舌尖的 U 形线，舌尖截面的 C-K-K-C 四个顶点就排在这条线上，
//     往下游 C 一直沿着它走到 y=125 接上棱线。于是 C-K-K-C 之间的块面只贴隔舌一侧，其余的只贴圆管；
//   · 隔舌面和圆唇前端的交线没有单独分（S8 和 S4 S5 仍合并成“隔舌一侧”一个面），原因见下面几何部分的说明。
// 螺旋段的分区没有变，两段在 y=0 截面上逐块对接。
bh.reset();
await bh.importStep('caseinlet.STEP', { deflection: 0.0001 });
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
const [VIN, VSP] = bh.solids();
const curveNear = (v, p) => {
  let best = null, bd = Infinity;
  for (const c of bh.curves(i => i.solid === v)) { const d = bh.closestOn(c, p).d; if (d < bd) { bd = d; best = c; } }
  return best;
};
const sample = (c, M) => Array.from({ length: M + 1 }, (_, k) => bh.curvePoint(c, k / M));
const on = x => p => bh.closestOn(x, p).p;

// ---------- 进口管的几何 ----------
const sIn = bh.surfaces(i => i.solid === VIN).map(s => bh.surfaceInfo(s));
const portIn = sIn.find(i => i.type === 'plane' && i.center[1] > 300).name;            // 进口圆面 y=600
const stripIn = sIn.find(i => i.type === 'cyl').name;                                  // 出口带（0 ~ 21.7°）
// 棱线（喉部壁面 / 隔舌面与外壁的交线）有一段合并壁面后会消失，先取样；按 y 排序后可以按 y 插值
const ridgeIn = {};
for (const s of SG) {
  const pts = [[458.1, 46.7, s * 53.4], [455.9, 119, s * 54.5], [462, 193.2, s * 66.4]].flatMap(p => sample(curveNear(VIN, p), 300));
  ridgeIn[s] = pts.sort((a, b) => a[1] - b[1]);
}
const atY = (pts, Y) => {
  const k = pts.findIndex(p => p[1] >= Y);
  if (k <= 0) return pts[k < 0 ? pts.length - 1 : 0].slice();
  const a = pts[k - 1], b = pts[k];
  return V.lerp(a, b, b[1] > a[1] ? (Y - a[1]) / (b[1] - a[1]) : 0);
};
// 壁面分三组合并：y<125 的外壁（S0 S3）；圆管（S1 S2，两半是同一个管壁）；隔舌一侧（隔舌面 S8 和带圆唇的喉部壁面 S4 S5）。
// 圆管和隔舌面的交线（一条绕过舌尖的 U 形线）、y<125 那段棱线、y=125 的一圈接缝都留着，块的边沿着它们走；
// 隔舌面和圆唇前端的交线（S8 与 S4 S5 之间）并掉了：要把它也分出来，截面上得再多一列块并一直通到螺旋段，或者用退化块
const meshIn = sIn.filter(i => i.type === 'mesh'), lowIn = meshIn.filter(i => i.bbox[1][1] < 126 && Math.abs(i.center[2]) > 60).map(i => i.name);
const pipeParts = meshIn.filter(i => i.bbox[1][1] > 500).map(i => i.name), tongueParts = meshIn.map(i => i.name).filter(x => !lowIn.includes(x) && !pipeParts.includes(x));
const outerLow = bh.joinSurfaces(lowIn), pipeIn = bh.joinSurfaces(pipeParts), tongue = bh.joinSurfaces(tongueParts);
const tongueU = bh.joinCurves(SG.map(s => curveNear(VIN, [459.9, 262.1, s * 62.8])));  // 隔舌面的轮廓：从 y=125 绕过舌尖（y=375）回到 y=125
const rimIn = bh.joinCurves(bh.surfaceInfo(portIn).curves);
const Y_SEAM = 125.035, seamIn = bh.joinCurves(SG.map(s => curveNear(VIN, [600, Y_SEAM, s * 124.2])));
const cutArc = bh.joinCurves(SG.map(s => curveNear(VIN, [600.9, 0, s * 123.7])));     // y=0 截面：外圆弧
const ridgeLow = {}, cutLip = {}, edgeIn = {};
for (const s of SG) {
  ridgeLow[s] = bh.joinCurves([curveNear(VIN, [458.1, 46.7, s * 53.4]), curveNear(VIN, [455.9, 119, s * 54.5])]);
  cutLip[s] = curveNear(VIN, [492.2, 0, s * 42.2]);
  edgeIn[s] = curveNear(VIN, [487.81, 93.32, s * H]);
}
const cutStrip = curveNear(VIN, [R0, 0, 0]), endIn = curveNear(VIN, [461.59, 183.314, 0]);
const A_END = Math.atan2(183.314, 461.59) / RAD;                                       // 进口管里出口带的尽头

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
const parts = x => x + '（' + bh.surfaceInfo(x).parts.join(' ') + ' 合并）';
bh.print('进口管：圆管 ' + parts(pipeIn) + '，隔舌一侧 ' + parts(tongue) + '，y<125 的外壁 ' + parts(outerLow) + '，出口带 ' + stripIn + '，进口圆面 ' + portIn);
bh.print('螺旋段：外壁 ' + outerSp + '，喉部 ' + throatSp[-1] + ' ' + throatSp[1] + '，出口带 ' + stripSp + '，封头 ' + capSp);

// ---------- 截面 ----------
// 每个截面：顶点 E K C Q D R X（各有 z<0、z>0 两个），截面内的二维坐标 (a 向外, b 沿 z)，外圆弧的圆心 a0、半径 rho，
// walls(s) = 棱线两侧的几何（外壁, 喉部一侧）
const YS = [600, 525, 455, 368, 320, 258, 199, 160, Y_SEAM, 85, 42, 0], JT = 3, JR = 4, JS = 6, JM = 8, J0 = YS.length - 1;   // 舌尖、第一个有棱线的截面、出口带的尽头、y=125 的接缝、y=0
const Y_TIP = [352, 372.5], TIP_H = 0.55, LEAN = 0.5;                                                            // 舌尖截面上 C、K 在隔舌轮廓线上的位置（y）；C 的内圈顶点压低、往轮廓线外侧偏的比例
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
YS.forEach((Y, j) => {
  const outer = j > JM ? outerLow : pipeIn;
  const sec = { to3: (a, b) => [a, Y, b], to2: p => [p[0], p[2]], walls: () => [outer, j < JR ? pipeIn : tongue] };
  const ao = bh.closestOn(outer, [900, Y, 0]).p[0];
  if (Y > 330) {
    // 圆管段：左侧没有特征，C、K 也放在圆上
    const al = bh.closestOn(pipeIn, [300, Y, 0]).p[0], put = on(j === 0 ? rimIn : pipeIn);
    sec.a0 = (ao + al) / 2; sec.rho = (ao - al) / 2;
    if (j === JT) {
      // 舌尖截面：C、K 四个顶点放在隔舌面的轮廓线上，绕着舌尖排（这个截面在壁面上不是平的）。
      // 于是它上游的块面全在圆管上，下游 C-K-K-C 之间的块面全在隔舌面上
      arcPoints(sec, s => on(tongueU)(atY(ridgeIn[s], Y_TIP[0])), put);
      sec.K = SG.map(s => on(tongueU)(atY(ridgeIn[s], Y_TIP[1])));
    } else {
      arcPoints(sec, s => put(sec.to3(sec.a0 + sec.rho * Math.cos(155 * RAD), s * sec.rho * Math.sin(155 * RAD))), put);
      sec.K = SG.map(s => put([sec.a0 - sec.rho - 15, Y, s * 27]));
    }
  } else {
    const c = atY(ridgeIn[1], Y);
    sec.a0 = (ao * ao - c[0] * c[0] - c[2] * c[2]) / (2 * (ao - c[0])); sec.rho = ao - sec.a0;
    // y=0 是和螺旋段共用的截面，y=125 是外壁两组面的接缝：外圆弧上的顶点放在这两圈线上
    arcPoints(sec, s => atY(ridgeIn[s], Y), on(j === J0 ? cutArc : j === JM ? seamIn : outer));
    if (j === J0) sec.K = SG.map(s => bh.closestOn(cutLip[s], lipTop(tongue, 0, s)).p);
    else sec.K = j > JS ? SG.map(s => lipTop(tongue, Math.asin(Y / R0) / RAD, s)) : SG.map(s => bh.closestOn(tongue, [455, Y, s * 27]).p);
    if (j >= JS) sec.E = SG.map(s => cyl(R0, j === JS ? A_END : Math.asin(Y / R0) / RAD, s * H));
  }
  inside(sec);
  S.push(sec);
});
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
bh.print('截面 ' + S.length + ' 个：进口管 ' + YS.length + '（y=' + YS.join(' ') + '），螺旋段 ' + TH.length + '（每 10°）+ 转向封头的 ' + NF + ' 个，封头 1');

// ---------- 一串块：先在抽象坐标里建 3×3×n 的格子，删掉用不到的，再把每个截面的顶点搬到位 ----------
bh.block([0, 0, 0], [3, 3, n]);
for (const x of [1, 2]) bh.splitAt(bh.edgeAt([x - 0.5, 0, 0]), [x, 0, 0]);
for (const y of [1, 2]) bh.splitAt(bh.edgeAt([0, y - 0.5, 0]), [0, y, 0]);
for (let j = 1; j < n; j++) bh.splitAt(bh.edgeAt([0, 0, j]), [0, 0, j]);
bh.deleteBlocks(bh.blocks(c => c[0] < 1 && (c[1] < 1 || c[1] > 2 || c[2] < JS)));
bh.setGroup(bh.blocks(c => c[2] < J0), 'caseinlet');
bh.setGroup(bh.blocks(c => c[2] > J0), 'caseoutlet');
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
// 线：进口一圈、y=0 截面和封头的轮廓、y=125 的接缝、出口带的两条边和尽头、棱线
bh.associate(ARC.concat([['K', 1], ['K', 0]]).map(([k, i]) => g(0, k, i)).concat(arcEdges(0), [e(g(0, 'C', 1), g(0, 'K', 1)), e(g(0, 'K', 1), g(0, 'K', 0)), e(g(0, 'K', 0), g(0, 'C', 0))]), rimIn, false);
const outline = (j, lip, arc, strip) => {
  for (const i of [0, 1]) bh.associate([g(j, 'K', i), e(g(j, 'E', i), g(j, 'K', i)), e(g(j, 'K', i), g(j, 'C', i))], lip[SG[i]], false);
  bh.associate(ARC.slice(1, -1).map(([k, i]) => g(j, k, i)).concat(arcEdges(j)), arc, false);
  bh.associate(e(g(j, 'E', 0), g(j, 'E', 1)), strip, false);
};
outline(J0, cutLip, cutArc, cutStrip);
outline(n, capLip, capArc, capEnd);
bh.associate(ARC.slice(1, -1).map(([k, i]) => g(JM, k, i)).concat(arcEdges(JM)), seamIn, false);
bh.associate(e(g(JS, 'E', 0), g(JS, 'E', 1)), endIn, false);
// 隔舌面的轮廓：舌尖截面上的 C-K-K-C 三条边，和从舌尖到 y=125 的两串 C-C 边
bh.associate([e(g(JT, 'K', 0), g(JT, 'K', 1))], tongueU, false);
for (const i of [0, 1]) {
  const tu = [g(JT, 'K', i), e(g(JT, 'C', i), g(JT, 'K', i)), g(JM, 'C', i)];
  for (let j = JT; j < JM; j++) tu.push(g(j, 'C', i), e(g(j, 'C', i), g(j + 1, 'C', i)));
  bh.associate(tu, tongueU, false);
}
for (const i of [0, 1]) {
  const s = SG[i], ein = [], esp = [], rin = [], rsp = [];
  for (let j = JS; j < n; j++) (j < J0 ? ein : esp).push(e(g(j, 'E', i), g(j + 1, 'E', i)));
  for (let j = JM; j < n; j++) (j < J0 ? rin : rsp).push(e(g(j, 'C', i), g(j + 1, 'C', i)));
  bh.associate(ein, edgeIn[s], false); bh.associate(esp, edgeSp[s], false);
  bh.associate(rin, ridgeLow[s], false); bh.associate(rsp, ridgeSp[s], false);
}
// 面：进口管分圆管（y>125 的外圆弧，和舌尖上游的整圈）、隔舌一侧（舌尖下游 C-K-K-C 之间，有出口带后是 C-K-E）、y<125 的外壁；
// 螺旋段分外壁、上下喉部；出口带、进口圆面、封头各贴各的
const fPipe = [], fTongue = [quad(JS, [['E', 0], ['E', 1], ['K', 1], ['K', 0]])], fLow = [], fOut = [], fTh = { '-1': [], 1: [] }, fStripIn = [], fStripSp = [];
for (let j = 0; j < n; j++) {
  const outer = ARC.slice(1).map(([k, i], q) => slab(j, ARC[q][0], ARC[q][1], k, i));
  const th = i => [slab(j, 'K', i, 'C', i)].concat(j >= JS ? [slab(j, 'E', i, 'K', i)] : []);
  if (j < J0) { (j < JM ? fPipe : fLow).push(...outer); (j < JT ? fPipe : fTongue).push(...th(0), ...th(1), ...(j < JS ? [slab(j, 'K', 0, 'K', 1)] : [])); }
  else { fOut.push(...outer); fTh[-1].push(...th(0)); fTh[1].push(...th(1)); }
  if (j >= JS) (j < J0 ? fStripIn : fStripSp).push(slab(j, 'E', 0, 'E', 1));
}
bh.associate(fPipe, pipeIn, false);
bh.associate(fTongue, tongue, false);
bh.associate(fLow, outerLow, false);
bh.associate(fOut, outerSp, false);
for (const s of SG) bh.associate(fTh[s], throatSp[s], false);
bh.associate(fStripIn, stripIn, false);
bh.associate(fStripSp, stripSp, false);
bh.associate(secFaces(0), portIn, false);
bh.associate(secFaces(n), capSp, false);

// ---------- O 型切分（一圈）：进口圆面、出口带、封头不包边 ----------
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
const in1 = split(bh.blocks(), secFaces(0).concat(fStripIn, fStripSp, secFaces(n)), NL);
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
    // 舌尖截面上 C、K 绕着舌尖排在轮廓线上，那里隔舌面刚从管壁上长出来，两侧壁面几乎共面：内圈顶点直接朝管轴走
    const tip = j === JT, dir = tip ? V.norm(V.sub([sec.a0, C3[1], 0], C3)) : V.len(sum) > 0.6 ? V.norm(sum) : V.norm(V.sub(c3, C3));
    const L = tip ? [TIP_H * t, TIP_H * (t + tb)] : [Math.min(t / Math.sin(half * RAD), Lmax), Math.min((t + tb) / Math.sin(half * RAD), LF[1] * Math.min(dq, dk))];
    L[1] = Math.max(L[1], 1.3 * L[0]);
    // 舌尖截面上，C 处轮廓线是光滑的，C-K 和沿流向的 C-C 两条边在壁面上首尾相接成 180°（轮廓线绕舌尖拐弯，拐点只能落在光滑曲线上）。
    // 芯部靠这条棱的块在 C 的内圈顶点处有三条边：去 K 的、沿流向的（这两条方向相反）、去 Q 的，三条都躺在内圈面里，体积为零。
    // 所以这个内圈顶点压低到 TIP_H × 厚度（内圈在这里凹下去一点，三条边就不共面），再往轮廓线外侧偏 LEAN × 厚度
    let lean = [0, 0, 0];
    if (tip) { lean = V.norm(V.cross(V.sub(sec.K[i], S[j + 1].C[i]), dir)); if (lean[2] * SG[i] < 0) lean = V.mul(lean, -1); }
    const iC = () => L.map(l => V.add(C3, V.add(V.mul(dir, l), V.mul(lean, LEAN * l / (tip ? TIP_H : 1)))));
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
    put('K', i, two(dK, hit(K, [1, 0])).map(d => tip ? V.add(sec.K[i], [d, 0, 0]) : sec.to3(K[0] + d, K[1])));
    // 棱线上的第二步：螺旋段里从第一步的位置出发，朝“第一步的 Q 点方向”和喉部壁面方向的平分线走（棱线两侧壁面弯得不一样，
    // 直接沿原来的辐条延长会让内圈的一侧压扁）
    const pC = iC();
    if (j > J0) {
      const b = V.add(V.mul(V.norm(V.sub(P1['Q' + i], pC[0])), TWEAK), t2);
      if (V.len(b) > 0.3) pC[1] = V.add(pC[0], V.mul(V.norm(b), L[1] - L[0]));
    }
    put('C', i, pC);
    if (sec.E) put('E', i, [T1, T1 + Math.min(TBE, tb)].map(d => j === JS ? cyl(R0, A_END - d / R0 / RAD, SG[i] * (H - d)) : [sec.E[i][0], sec.E[i][1], SG[i] * (H - d)]));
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
  const outerOf = j => (j < JM ? pipeIn : j < J0 ? outerLow : outerSp), tgt = {};
  const add = (x, ed) => { (tgt[x] = tgt[x] || []).push(ed); };
  for (let j = 0; j < n; j++) {                                                      // 封头另外处理
    const oSec = j === 0 ? rimIn : outerOf(j);
    ARC.slice(1).forEach(([k, i], q) => { if (k === 'C' || ARC[q][0] === 'C') add(oSec, ie(j, ARC[q][0], ARC[q][1], k, i)); });
    // 舌尖截面上的 C-K-K-C 在圆管和隔舌面的交线上，算圆管的
    const inner = i => (j === 0 ? rimIn : j <= JT ? pipeIn : j < J0 ? tongue : throatSp[SG[i]]);
    for (const i of [0, 1]) {
      add(inner(i), ie(j, 'K', i, 'C', i));
      if (G[j].E && j > JS) add(inner(i), ie(j, 'E', i, 'K', i));    // 出口带尽头那个截面上圆唇还没长出来，保持直线
    }
    if (!G[j].E) add(inner(0), ie(j, 'K', 0, 'K', 1));
    // 沿流向
    for (const i of [0, 1]) {
      for (const k of ['C', 'Q', 'D', 'R']) add(outerOf(j), ie(j, k, i, k, i, j + 1));
      add(j < JT ? pipeIn : j < J0 ? tongue : throatSp[SG[i]], ie(j, 'K', i, 'K', i, j + 1));
    }
  }
  for (const x in tgt) bh.associate(tgt[x], x, false);
  // 封头不包边，它上面绕圆唇的内圈边是平面上的直线，会切进圆唇的轮廓：关联到圆唇的轮廓线上（同样保持两端的偏移量）。
  // 两端的顶点仍然算封头面上的，进口圆面上的同理
  for (const i of [0, 1]) bh.associate([ie(n, 'E', i, 'K', i), ie(n, 'K', i, 'C', i)], capLip[SG[i]], false);
  const ends = { [portIn]: [], [capSp]: [] }, loose = [];
  for (const k of ['E', 'K', 'C', 'Q', 'D', 'R']) for (const i of [0, 1]) { if (k !== 'E') ends[portIn].push(g1(0, k, i)); ends[capSp].push(g1(n, k, i)); }
  for (const x in ends) bh.associate(ends[x], x, false);
  // 其余截面上的内圈顶点本身不在这些面上，去掉它们被顺带加上的关联
  for (let j = 1; j < n; j++) for (const k of ['K', 'C', 'Q', 'D', 'R']) for (const i of [0, 1]) loose.push(g1(j, k, i));
  bh.unassociate(loose);
}

// ---------- 上游圆管段：舌尖之前截面上没有特征，合并成一个芯块加四个 O 型块 ----------
// 芯部 6 块并成 1 块、O 型圈 10 块并成 4 块（角点在 C、D），再沿流向并起来。被并掉的块的顶点和边都留着（复合边 / 复合面），
// 壁面上的位置不变，下游一侧仍然和舌尖截面上的 6 + 10 块逐面对接
{
  const blockOf = vs => { const set = new Set(vs), r = bh.blocks((c, info) => info.verts.every(v => set.has(v))); if (r.length !== 1) throw new Error('找不到块 ' + vs.join(' ')); return r[0]; };
  const two = (j, q, get) => [j, j + 1].flatMap(jj => q.map(([k, i]) => get(jj, k, i)));
  const fuse = list => list.reduce((a, b) => bh.fuseBlocks(a, b));
  const ROW = [[[['C', 0], ['K', 0], ['X', 0], ['Q', 0]], [['K', 0], ['K', 1], ['X', 1], ['X', 0]], [['K', 1], ['C', 1], ['Q', 1], ['X', 1]]],
    [[['Q', 0], ['X', 0], ['R', 0], ['D', 0]], [['X', 0], ['X', 1], ['R', 1], ['R', 0]], [['X', 1], ['Q', 1], ['D', 1], ['R', 1]]]];
  const WALL = ARC.concat([['K', 1], ['K', 0]]), SIDE = [[7, 8, 9], [0, 1], [2, 3, 4], [5, 6]];   // 壁面一圈的 10 段，按 C、D 分成 4 组
  const merged = [];
  for (let j = 0; j < JT - 1; j++) {
    const coreB = fuse(ROW.map(row => fuse(row.map(q => blockOf(two(j, q, g1))))));
    const ring = SIDE.map(grp => fuse(grp.map(q => { const ab = [WALL[q], WALL[(q + 1) % 10]]; return blockOf(two(j, ab, g).concat(two(j, ab, g1))); })));
    merged.push([coreB].concat(ring));
  }
  for (let q = 0; q < 5; q++) fuse(merged.map(m => m[q]));
}

// ---------- 离散 ----------
bh.setSize(SIZE);
// 圆唇是 R≈9.5 的圆角，按 SIZE 只会分到 1 ~ 3 段。上半圈连同喉部壁面（K-C）加密到 6 段；
// 下半圈（E-K）保持 1 段：它和出口带尽头的隔舌板是同一排单元，那里隔舌板与出口带只夹 22°，一加密就出现质量接近 0 的单元
for (const i of [0, 1]) bh.setN(e(g(J0, 'K', i), g(J0, 'C', i)), 6);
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
bh.exportBDF('case.bdf');
bh.assert(m.negative === 0, '没有负体积单元');
bh.assert(m.qmin > 0.05, '最小质量 > 0.05');
bh.assert(dev.max < 0.05, '边界节点在几何面上（偏差 < 0.05 mm）');
