import sys
sys.path.insert(0, "/spack/opt/spack/linux-ubuntu24.04-x86_64/gcc-13.3.0/magix3d-2.7.0-iafl5epiq5vsra3os4sumsirr45f3ve2/lib/python3.11/site-packages")
import pyMagix3D as Mgx3D
ctx = Mgx3D.getStdContext()
gm = ctx.getGeomManager()
P = Mgx3D.Point; V = Mgx3D.Vector
gm.newCylinder(P(-2,0,0), 0.5, V(4,0,0), 360, "A")
gm.newCylinder(P(0,0,0), 0.35, V(0,0,2), 360, "B")
gm.fuse(["Vol0000","Vol0001"])
gm.exportSTEP("/root/bh_tee.step")
print("TEE volumes:", gm.getVolumes())
