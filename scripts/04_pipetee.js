// pipetee.stp：主管沿 Z（r=50，z=-450…250），支管沿 +Y（r=40，到 y=250）
// 圆柱面在 STEP 里被分成两半，相贯线也是两段，在 z=0 处接于两个几何点，所以在 z=0 也切一刀
bh.reset();
await bh.importStep('pipetee.stp');
const R = 50, rb = 40, z0 = -450, z1 = 250, yTop = 250;
const qx = rb * Math.cos(Math.PI / 3), qz = rb * Math.sin(Math.PI / 3);   // 支管截面上每 60° 放一个顶点

bh.block([-R, -R, z0], [R, R, z1]);
for (const z of [-qz, 0, qz]) bh.splitAt(bh.edgeAt([-R, -R, z]), [-R, -R, z]);
bh.extrude(bh.faceAt([0, R, -qz / 2]), yTop - R, 10);
bh.extrude(bh.faceAt([0, R, qz / 2]), yTop - R, 10);
bh.print('粘合两个支管块：' + bh.glue(1e-6) + ' 对顶点');

// 支管根部：z=0 的两个顶点放到几何点上，其余四个放到相贯线上
const yq = Math.sqrt(R * R - qz * qz), mid = {}, corner = {};
for (const sx of [-1, 1]) {
  mid[sx] = bh.vertexAt([sx * R, R, 0]);
  bh.associate(mid[sx], bh.pointAt([sx * rb, 30, 0]), true);
}
for (const sz of [-1, 1]) {
  const curve = bh.curveAt([0, 30, sz * rb]);
  for (const sx of [-1, 1]) {
    const v = corner[sx + ',' + sz] = bh.vertexAt([sx * R, R, sz * qz]);
    bh.moveVertex(v, [sx * qx, yq, sz * qz]);
    bh.associate(v, curve, true);
  }
  bh.associate([bh.edgeBetween(corner['-1,' + sz], corner['1,' + sz]),
    bh.edgeBetween(corner['-1,' + sz], mid[-1]), bh.edgeBetween(corner['1,' + sz], mid[1])], curve);
}

const isEnd = c => Math.abs(c[2] - z0) < 1e-6 || Math.abs(c[2] - z1) < 1e-6 || Math.abs(c[1] - yTop) < 1e-6;
const side = bh.boundaryFaces(c => !isEnd(c));
const mainFaces = side.filter(f => bh.center(f)[1] < 60), branchFaces = side.filter(f => bh.center(f)[1] >= 60);
// 解析投影不看裁剪边界，主管两半是同一个圆柱，统一关联到没开孔的那一半
const mainCyl = bh.surfaces({ type: 'cyl', axis: 'z' }).find(s => bh.center(s)[1] < 0);
bh.associate(mainFaces, mainCyl, true);
for (const s of bh.surfaces({ type: 'cyl', axis: 'y' })) {
  const sz = Math.sign(bh.center(s)[2]);
  bh.associate(branchFaces.filter(f => Math.sign(bh.center(f)[2]) === sz), s, true);
}

bh.setSize(12);
bh.ogrid(bh.blocks(), bh.boundaryFaces(isEnd), 0.55, 4);

// 沿管道方向的尺寸跟着端面走：取进口 / 出口截面上网格边的平均长度（边长之和 / 段数之和），主管和支管各算各的，
// 这样沿流向的单元和截面上的单元差不多大（原先统一 12，比截面上的单元长）
const sizeOn = on => {
  let len = 0, n = 0;
  bh.edges((c, e) => { if (on(e.a) && on(e.b)) { len += V.len(V.sub(e.b, e.a)); n += e.n; } });
  return len / n;
};
const along = k => bh.edges((c, e) => Math.abs(e.b[k] - e.a[k]) > 0.9 * V.len(V.sub(e.b, e.a)) && (k === 2 || c[1] > R));
const hMain = sizeOn(p => Math.abs(p[2] - z0) < 1e-6), hBranch = sizeOn(p => Math.abs(p[1] - yTop) < 1e-6);
bh.setSize(hMain, along(2));
bh.setSize(hBranch, along(1));
bh.print('沿管道方向的尺寸：主管 ' + hMain.toFixed(2) + '，支管 ' + hBranch.toFixed(2) + '（取自进出口截面的平均边长）');

// 流体边界：端面按组名导出为进口 / 出口，没有分组的外表面在导出时自动归为壁面
bh.setGroup(bh.boundaryFaces(c => Math.abs(c[2] - z0) < 1e-6), 'inlet_main');
bh.setGroup(bh.boundaryFaces(c => Math.abs(c[1] - yTop) < 1e-6), 'inlet_branch');
bh.setGroup(bh.boundaryFaces(c => Math.abs(c[2] - z1) < 1e-6), 'outlet');

const m = bh.mesh();
const dev = bh.surfaceDeviation();
bh.print('块 ' + bh.counts().blocks + '，六面体 ' + m.hexa + '，节点 ' + m.nodes + '，最小质量 ' + m.qmin.toFixed(3) + '，平均 ' + m.qavg.toFixed(3) + '，负体积 ' + m.negative);
bh.print('壁面节点到圆柱面最大偏差 ' + dev.max.toExponential(2) + '（' + dev.nodes + ' 个节点，主管半径 50）');
// 模型单位是 mm，Fluent 按 m 读取，所以乘 0.001
const cfd = bh.exportMSH('pipetee.msh', { scale: 0.001 });
bh.exportCGNS('pipetee.cgns', { scale: 0.001 });
bh.print('流体网格边界：' + cfd.boundaries.map(b => b.name + ' ' + b.type + ' ' + b.faces + ' 个面').join('，'));
bh.exportBDF('pipetee.bdf');
bh.assert(cfd.boundaries.length === 4 && cfd.boundaries.every(b => b.faces > 0), '3 个进出口加壁面');
bh.assert(m.negative === 0, '没有负体积单元');
bh.assert(dev.max < 1e-2, '壁面节点在圆柱面上（偏差 < 0.01）');
