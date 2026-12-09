import sys
sys.path.insert(0, "/spack/opt/spack/linux-ubuntu24.04-x86_64/gcc-13.3.0/magix3d-2.7.0-iafl5epiq5vsra3os4sumsirr45f3ve2/lib/python3.11/site-packages")
import pyMagix3D as Mgx3D
ctx = Mgx3D.getStdContext()
gm = ctx.getGeomManager()
P = Mgx3D.Point; V = Mgx3D.Vector

# cone frustum along z: radius 1 at z = 0, radius 0.5 at z = 2. Its lateral face has no analytic form in BlockHex
# (plane / cylinder / sphere only), so it exercises the exact projection on the B-Rep; the nearest point of a
# cone frustum has a closed form the tests compare with.
ctx.clearSession()
try:
    gm.newCone(1.0, 0.5, V(0, 0, 2), 360, "K")
    gm.exportSTEP("/root/bh_cone.step")
    print("MAGIX cone ok")
except Exception as e:
    print("MAGIX cone failed: %s" % str(e)[:300])
