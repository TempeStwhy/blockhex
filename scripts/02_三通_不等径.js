// 不等径三通 bh_tee.step：主管沿 X（r=0.5），支管沿 +Z（r=0.35）
bh.reset();
await bh.importStep('bh_tee.step');
const rb = 0.35;

// 主管一个块，在支管两侧各切一刀，中间块的顶面拉伸成支管块
bh.block([-2, -0.5, -0.5], [2, 0.5, 0.5]);
for (const x of [-rb, rb]) bh.splitAt(bh.edgeAt([x, -0.5, -0.5]), [x, -0.5, -0.5]);
bh.extrude(bh.faceAt([0, 0, 0.5]), 1.5, 8);

// 支管根部 4 个顶点和 4 条边贴到相贯线上
const curve = bh.curves({ type: 'poly' })[0];
const jv = [[-rb, -0.5], [rb, -0.5], [rb, 0.5], [-rb, 0.5]].map(([x, y]) => bh.vertexAt([x, y, 0.5]));
bh.associate(jv, curve, true);
bh.associate(jv.map((v, i) => bh.edgeBetween(v, jv[(i + 1) % 4])), curve);

// 侧面贴到两个圆柱面
const isEnd = c => Math.abs(Math.abs(c[0]) - 2) < 1e-6 || Math.abs(c[2] - 2) < 1e-6;
const side = bh.boundaryFaces(c => !isEnd(c));
const mainFaces = side.filter(f => bh.center(f)[2] < 0.6), branchFaces = side.filter(f => bh.center(f)[2] >= 0.6);
bh.associate(mainFaces, bh.surfaces({ type: 'cyl', axis: 'x' })[0], true);
bh.associate(branchFaces, bh.surfaces({ type: 'cyl', axis: 'z' })[0], true);

// 全部块做 O 型切分，三个端面不包边
bh.ogrid(bh.blocks(), bh.boundaryFaces(isEnd), 0.55, 4);

const m = bh.mesh();
const dev = bh.surfaceDeviation();
bh.print('块 ' + bh.counts().blocks + '，六面体 ' + m.hexa + '，节点 ' + m.nodes + '，最小质量 ' + m.qmin.toFixed(3) + '，平均 ' + m.qavg.toFixed(3) + '，负体积 ' + m.negative);
bh.print('壁面节点到圆柱面最大偏差 ' + dev.max.toExponential(2) + '（' + dev.nodes + ' 个节点）');
bh.assert(m.negative === 0, '没有负体积单元');
bh.assert(dev.max < 5e-5, "壁面节点在圆柱面上（偏差 < 5e-5，即半径的 1e-4）");
bh.exportBDF('bh_tee.bdf');
