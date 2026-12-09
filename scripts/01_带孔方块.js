// 带圆孔方块 bh_hollow_box.step：O 型切分 → 删中心块 → 孔壁关联圆柱 → 网格 → BDF
bh.reset();
await bh.importStep('bh_hollow_box.step');

const b = bh.blockOnSolid('V0');
const og = bh.ogrid([b], [bh.faceAt([0.5, 0.5, 1]), bh.faceAt([0.5, 0.5, 0])], 0.5, 5);
bh.deleteBlocks(og.inner);

const hole = bh.boundaryFaces(c => Math.hypot(c[0] - 0.5, c[1] - 0.5) < 0.3);
const cyl = bh.surfaces({ type: 'cyl' })[0];
bh.associate(hole, cyl, true);

const m = bh.mesh();
const dev = bh.surfaceDeviation();
bh.print('块 ' + bh.counts().blocks + '，六面体 ' + m.hexa + '，节点 ' + m.nodes + '，最小质量 ' + m.qmin.toFixed(3) + '，平均 ' + m.qavg.toFixed(3) + '，负体积 ' + m.negative);
bh.print('孔壁节点到圆柱面最大偏差 ' + dev.max.toExponential(2) + '（' + dev.nodes + ' 个节点）');
bh.assert(m.hexa === 2000 && m.nodes === 2640, '与 Magix3D 同流程结果一致（2000 六面体 / 2640 节点）');
bh.assert(m.negative === 0, '没有负体积单元');
bh.assert(dev.max < 1e-9, '孔壁节点在圆柱面上（偏差 < 1e-9）');
bh.exportBDF('bh_hollow_box.bdf');
