// 等径三通 bh_tee_equal.step：主管沿 X，支管沿 +Z，半径都是 0.5
// 相贯线在 (0, ±0.5, 0) 处有尖点，所以在 x=0 再切一刀，让块顶点落在尖点上
bh.reset();
await bh.importStep('bh_tee_equal.step');
const R = 0.5, xs = R * Math.cos(Math.PI / 6), ys = R * Math.sin(Math.PI / 6);   // 支管截面上每 60° 放一个顶点

bh.block([-2, -R, -R], [2, R, R]);
for (const x of [-xs, 0, xs]) bh.splitAt(bh.edgeAt([x, -R, -R]), [x, -R, -R]);
bh.extrude(bh.faceAt([-xs / 2, 0, R]), 1.5, 8);
bh.extrude(bh.faceAt([xs / 2, 0, R]), 1.5, 8);
bh.print('粘合两个支管块：' + bh.glue(1e-6) + ' 对顶点');
bh.setN([bh.edgeAt([-xs / 2, -R, -R]), bh.edgeAt([xs / 2, -R, -R])], 4);   // 支管下方两段各 4 格

const curve = bh.curves({ type: 'poly' })[0];
const kink = {}, corner = {};
for (const sy of [-1, 1]) {
  kink[sy] = bh.vertexAt([0, sy * R, R]);
  bh.moveVertex(kink[sy], [0, sy * R, 0]);
  for (const sx of [-1, 1]) {
    const v = corner[sx + ',' + sy] = bh.vertexAt([sx * xs, sy * R, R]);
    bh.moveVertex(v, [sx * xs, sy * ys, Math.sqrt(R * R - ys * ys)]);
  }
}
bh.associate([kink[-1], kink[1], ...Object.values(corner)], curve, true);
const je = [];
for (const sy of [-1, 1]) for (const sx of [-1, 1]) je.push(bh.edgeBetween(kink[sy], corner[sx + ',' + sy]));
for (const sx of [-1, 1]) je.push(bh.edgeBetween(corner[sx + ',-1'], corner[sx + ',1']));
bh.associate(je, curve);

const isEnd = c => Math.abs(Math.abs(c[0]) - 2) < 1e-6 || Math.abs(c[2] - 2) < 1e-6;
const side = bh.boundaryFaces(c => !isEnd(c));
const mainFaces = side.filter(f => bh.center(f)[2] < 0.6), branchFaces = side.filter(f => bh.center(f)[2] >= 0.6);
bh.associate(mainFaces, bh.surfaces({ type: 'cyl', axis: 'x' })[0], true);
bh.associate(branchFaces, bh.surfaces({ type: 'cyl', axis: 'z' })[0], true);

bh.ogrid(bh.blocks(), bh.boundaryFaces(isEnd), 0.55, 4);

const m = bh.mesh();
const dev = bh.surfaceDeviation();
bh.print('块 ' + bh.counts().blocks + '，六面体 ' + m.hexa + '，节点 ' + m.nodes + '，最小质量 ' + m.qmin.toFixed(3) + '，平均 ' + m.qavg.toFixed(3) + '，负体积 ' + m.negative);
bh.print('壁面节点到圆柱面最大偏差 ' + dev.max.toExponential(2) + '（' + dev.nodes + ' 个节点）');
bh.exportBDF('bh_tee_equal.bdf');
bh.assert(m.negative === 0, '没有负体积单元');
bh.assert(dev.max < 5e-5, "壁面节点在圆柱面上（偏差 < 5e-5，即半径的 1e-4）");
