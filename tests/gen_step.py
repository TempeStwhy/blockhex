import sys
sys.path.insert(0, "/spack/opt/spack/linux-ubuntu24.04-x86_64/gcc-13.3.0/magix3d-2.7.0-iafl5epiq5vsra3os4sumsirr45f3ve2/lib/python3.11/site-packages")
import pyMagix3D as Mgx3D
ctx = Mgx3D.getStdContext()
gm = ctx.getGeomManager(); tm = ctx.getTopoManager(); mm = ctx.getMeshManager()
P = Mgx3D.Point; V = Mgx3D.Vector
gm.newBox(P(0,0,0), P(1,1,1), "B")
gm.newCylinder(P(.5,.5,0), .2, V(0,0,1), 360, "C")
gm.cut(["Vol0000"], ["Vol0001"])
gm.exportSTEP("/root/bh_hollow_box.step")
tm.newFreeTopoOnGeometry("Vol0002")
tm.splitBlocksWithOgridV2(["Bl0000"], ["Fa0004","Fa0005"], .5, 5)
tm.destroy(["Bl0005"], True)
tm.setGeomAssociation(["Fa0021","Fa0019","Fa0020","Fa0018"], "Surf0006", True)
mm.newAllBlocksMesh()
print("MAGIX hollow box: blocks=%d regions=%d nodes=%d" % (tm.getNbBlocks(), mm.getNbRegions(), mm.getNbNodes()))
try:
    mm.writeMli("/root/bh_hollow_box.mli2")
except Exception as e:
    print("writeMli failed", e)
