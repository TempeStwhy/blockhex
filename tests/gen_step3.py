import sys
sys.path.insert(0, "/spack/opt/spack/linux-ubuntu24.04-x86_64/gcc-13.3.0/magix3d-2.7.0-iafl5epiq5vsra3os4sumsirr45f3ve2/lib/python3.11/site-packages")
import pyMagix3D as Mgx3D
ctx = Mgx3D.getStdContext()
gm = ctx.getGeomManager(); tm = ctx.getTopoManager(); mm = ctx.getMeshManager()
P = Mgx3D.Point; V = Mgx3D.Vector

def report(tag):
    try:
        mm.newAllBlocksMesh()
        print("MAGIX %s: blocks=%d regions=%d nodes=%d" % (tag, tm.getNbBlocks(), mm.getNbRegions(), mm.getNbNodes()))
    except Exception as e:
        print("MAGIX %s: blocks=%d mesh failed %s" % (tag, tm.getNbBlocks(), str(e)[:200]))

def step(tag, fn):
    try:
        fn()
    except Exception as e:
        print("MAGIX %s failed: %s" % (tag, str(e)[:300]))

# 1 box, structured block associated with the geometry
ctx.clearSession()
gm.newBox(P(0, 0, 0), P(2, 1, 1), "B")
gm.exportSTEP("/root/bh_box.step")
step("box", lambda: tm.newStructuredTopoOnGeometry("Vol0000"))
report("box structured")

# 2 cylinder, o-grid blocks
ctx.clearSession()
gm.newCylinder(P(0, 0, 0), 1, V(0, 0, 2), 360, "C")
gm.exportSTEP("/root/bh_cyl.step")
step("cyl", lambda: tm.newTopoOGridOnGeometry("Vol0000", 0.5))
report("cylinder ogrid 0.5")

# 3 sphere, o-grid blocks
ctx.clearSession()
gm.newSphere(P(0, 0, 0), 1, Mgx3D.Portion.ENTIER, "S")
gm.exportSTEP("/root/bh_sphere.step")
step("sphere", lambda: tm.newTopoOGridOnGeometry("Vol0000", 0.5))
report("sphere ogrid 0.5")
