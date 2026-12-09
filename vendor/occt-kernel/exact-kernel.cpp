#include "exact-kernel.hpp"

#include <BRep_Tool.hxx>
#include <BRepAdaptor_Curve.hxx>
#include <BRepAdaptor_Surface.hxx>
#include <BRepBuilderAPI_MakeVertex.hxx>
#include <BRepExtrema_DistShapeShape.hxx>
#include <BRepExtrema_ExtPC.hxx>
#include <BRepExtrema_ExtPF.hxx>
#include <NCollection_DataMap.hxx>
#include <Standard_Failure.hxx>
#include <TopExp_Explorer.hxx>
#include <gp_Cylinder.hxx>
#include <gp_Pln.hxx>
#include <gp_Sphere.hxx>
#include <TopoDS.hxx>
#include <TopoDS_Edge.hxx>
#include <TopoDS_Vertex.hxx>
#include <TopTools_ShapeMapHasher.hxx>

#include <cmath>
#include <memory>

namespace ExactKernel
{

// The extrema tools are built once per shape and reused for every point: BRepExtrema_DistShapeShape, which Magix3D
// calls for each point, decomposes the face into the same three kinds of sub-problems (point / face interior,
// point / edges, point / vertices) but rebuilds them on every call.
struct EdgeEntry
{
    TopoDS_Edge edge;
    std::unique_ptr<BRepExtrema_ExtPC> ext;
};

struct FaceEntry
{
    TopoDS_Face face;
    std::vector<int> edges;
    std::unique_ptr<BRepExtrema_ExtPF> ext;
};

static std::vector<FaceEntry> gFaces;
static std::vector<EdgeEntry> gEdges;
static NCollection_DataMap<TopoDS_Shape, int, TopTools_ShapeMapHasher> gEdgeIds;
static const std::vector<int> gNoEdges;

int RegisterFace (const TopoDS_Face& face)
{
    FaceEntry entry;
    entry.face = face;
    for (TopExp_Explorer ex (face, TopAbs_EDGE); ex.More (); ex.Next ()) {
        const TopoDS_Edge& edge = TopoDS::Edge (ex.Current ());
        if (BRep_Tool::Degenerated (edge) || !BRep_Tool::IsGeometric (edge)) {
            continue;
        }
        int edgeId = -1;
        if (gEdgeIds.IsBound (edge)) {
            edgeId = gEdgeIds.Find (edge);
        } else {
            edgeId = (int) gEdges.size ();
            EdgeEntry edgeEntry;
            edgeEntry.edge = edge;
            gEdges.push_back (std::move (edgeEntry));
            gEdgeIds.Bind (edge, edgeId);
        }
        // a seam edge is met twice in its face
        bool known = false;
        for (int id : entry.edges) {
            known = known || id == edgeId;
        }
        if (!known) {
            entry.edges.push_back (edgeId);
        }
    }
    gFaces.push_back (std::move (entry));
    return (int) gFaces.size () - 1;
}

static bool ValidFace (int id) { return id >= 0 && id < (int) gFaces.size (); }
static bool ValidEdge (int id) { return id >= 0 && id < (int) gEdges.size (); }

std::string FaceType (int faceId)
{
    if (!ValidFace (faceId)) {
        return "other";
    }
    try {
        BRepAdaptor_Surface surface (gFaces[faceId].face, Standard_False);
        switch (surface.GetType ()) {
            case GeomAbs_Plane: return "plane";
            case GeomAbs_Cylinder: return "cylinder";
            case GeomAbs_Cone: return "cone";
            case GeomAbs_Sphere: return "sphere";
            case GeomAbs_Torus: return "torus";
            case GeomAbs_BSplineSurface: return "bspline";
            default: return "other";
        }
    } catch (const Standard_Failure&) {
        return "other";
    }
}

std::vector<double> FaceParams (int faceId)
{
    std::vector<double> result;
    if (!ValidFace (faceId)) {
        return result;
    }
    try {
        BRepAdaptor_Surface surface (gFaces[faceId].face, Standard_False);
        switch (surface.GetType ()) {
            case GeomAbs_Plane: {
                gp_Pln plane = surface.Plane ();
                gp_Pnt o = plane.Location ();
                gp_Dir n = plane.Axis ().Direction ();
                result = { o.X (), o.Y (), o.Z (), n.X (), n.Y (), n.Z () };
                break;
            }
            case GeomAbs_Cylinder: {
                gp_Cylinder cylinder = surface.Cylinder ();
                gp_Pnt o = cylinder.Location ();
                gp_Dir a = cylinder.Axis ().Direction ();
                result = { o.X (), o.Y (), o.Z (), a.X (), a.Y (), a.Z (), cylinder.Radius () };
                break;
            }
            case GeomAbs_Sphere: {
                gp_Sphere sphere = surface.Sphere ();
                gp_Pnt o = sphere.Location ();
                result = { o.X (), o.Y (), o.Z (), sphere.Radius () };
                break;
            }
            default:
                break;
        }
    } catch (const Standard_Failure&) {
        result.clear ();
    }
    return result;
}

const std::vector<int>& FaceEdges (int faceId)
{
    return ValidFace (faceId) ? gFaces[faceId].edges : gNoEdges;
}

std::string EdgeType (int edgeId)
{
    if (!ValidEdge (edgeId)) {
        return "other";
    }
    try {
        BRepAdaptor_Curve curve (gEdges[edgeId].edge);
        switch (curve.GetType ()) {
            case GeomAbs_Line: return "line";
            case GeomAbs_Circle: return "circle";
            default: return "other";
        }
    } catch (const Standard_Failure&) {
        return "other";
    }
}

static void Keep (const gp_Pnt& candidate, double squareDistance, gp_Pnt& best, double& bestSquareDistance)
{
    if (squareDistance < bestSquareDistance) {
        bestSquareDistance = squareDistance;
        best = candidate;
    }
}

static void EdgeExtrema (EdgeEntry& entry, const TopoDS_Vertex& vertex, const gp_Pnt& point, gp_Pnt& best, double& bestSquareDistance)
{
    if (!entry.ext) {
        entry.ext.reset (new BRepExtrema_ExtPC ());
        entry.ext->Initialize (entry.edge);
    }
    BRepExtrema_ExtPC& ext = *entry.ext;
    ext.Perform (vertex);
    if (ext.IsDone ()) {
        for (int i = 1; i <= ext.NbExt (); i++) {
            Keep (ext.Point (i), ext.SquareDistance (i), best, bestSquareDistance);
        }
    }
    // the two ends of the edge (the vertices of the face are all ends of its edges)
    double first = 0.0, last = 0.0;
    Handle (Geom_Curve) curve = BRep_Tool::Curve (entry.edge, first, last);
    if (!curve.IsNull ()) {
        for (double u : { first, last }) {
            gp_Pnt end = curve->Value (u);
            Keep (end, end.SquareDistance (point), best, bestSquareDistance);
        }
    }
}

static bool Result (const gp_Pnt& point, const gp_Pnt& best, double bestSquareDistance, double out[4])
{
    if (!(bestSquareDistance < 1e300)) {
        return false;
    }
    out[0] = best.X (); out[1] = best.Y (); out[2] = best.Z ();
    out[3] = point.Distance (best);
    return true;
}

bool ProjectOnEdge (int edgeId, double x, double y, double z, double out[4])
{
    if (!ValidEdge (edgeId)) {
        return false;
    }
    try {
        gp_Pnt point (x, y, z), best;
        double bestSquareDistance = 1e300;
        TopoDS_Vertex vertex = BRepBuilderAPI_MakeVertex (point);
        EdgeExtrema (gEdges[edgeId], vertex, point, best, bestSquareDistance);
        return Result (point, best, bestSquareDistance, out);
    } catch (const Standard_Failure&) {
        return false;
    }
}

bool ProjectOnFace (int faceId, double x, double y, double z, double out[4])
{
    if (!ValidFace (faceId)) {
        return false;
    }
    try {
        FaceEntry& entry = gFaces[faceId];
        gp_Pnt point (x, y, z), best;
        double bestSquareDistance = 1e300;
        TopoDS_Vertex vertex = BRepBuilderAPI_MakeVertex (point);
        // extrema inside the trimmed face
        if (!entry.ext) {
            entry.ext.reset (new BRepExtrema_ExtPF ());
            entry.ext->Initialize (entry.face, Extrema_ExtFlag_MINMAX, Extrema_ExtAlgo_Grad);
        }
        BRepExtrema_ExtPF& ext = *entry.ext;
        ext.Perform (vertex, entry.face);
        if (ext.IsDone ()) {
            for (int i = 1; i <= ext.NbExt (); i++) {
                Keep (ext.Point (i), ext.SquareDistance (i), best, bestSquareDistance);
            }
        }
        // extrema on the border
        for (int edgeId : entry.edges) {
            EdgeExtrema (gEdges[edgeId], vertex, point, best, bestSquareDistance);
        }
        return Result (point, best, bestSquareDistance, out);
    } catch (const Standard_Failure&) {
        return false;
    }
}

static bool Reference (const TopoDS_Shape& shape, double x, double y, double z, double out[4])
{
    try {
        gp_Pnt point (x, y, z);
        TopoDS_Vertex vertex = BRepBuilderAPI_MakeVertex (point);
        BRepExtrema_DistShapeShape extrema (vertex, shape);
        bool isDone = extrema.IsDone ();
        if (!isDone) {
            isDone = extrema.Perform ();
        }
        if (!isDone || extrema.NbSolution () < 1) {
            return false;
        }
        gp_Pnt best = extrema.PointOnShape2 (1);
        return Result (point, best, point.SquareDistance (best), out);
    } catch (const Standard_Failure&) {
        return false;
    }
}

bool ProjectOnFaceReference (int faceId, double x, double y, double z, double out[4])
{
    return ValidFace (faceId) && Reference (gFaces[faceId].face, x, y, z, out);
}

bool ProjectOnEdgeReference (int edgeId, double x, double y, double z, double out[4])
{
    return ValidEdge (edgeId) && Reference (gEdges[edgeId].edge, x, y, z, out);
}

int FaceCount () { return (int) gFaces.size (); }
int EdgeCount () { return (int) gEdges.size (); }

void Release ()
{
    gFaces.clear ();
    gEdges.clear ();
    gEdgeIds.Clear ();
}

}
