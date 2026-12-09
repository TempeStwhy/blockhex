#pragma once

// Exact geometry queries on the B-Rep shapes of an imported file (BlockHex addition to occt-import-js).
// The importer normally throws the shapes away after tessellation; with the import parameter
// keepShapes the faces and their edges are kept in a registry and addressed by integer ids.

#include <TopoDS_Face.hxx>

#include <string>
#include <vector>

namespace ExactKernel
{

// returns the id of the face; its non-degenerated edges are registered too (an edge shared by two faces gets one id)
int RegisterFace (const TopoDS_Face& face);

// "plane" "cylinder" "cone" "sphere" "torus" "bspline" "other"
std::string FaceType (int faceId);
// the surface itself, for the types that have a closed-form projection (empty otherwise):
// plane: a point and the normal (6 values); cylinder: a point of the axis, its direction, the radius (7); sphere: centre, radius (4)
std::vector<double> FaceParams (int faceId);
const std::vector<int>& FaceEdges (int faceId);
// "line" "circle" "other"
std::string EdgeType (int edgeId);

// nearest point of the trimmed face / of the edge; out = x, y, z, distance. false when the id is unknown or OCC failed.
bool ProjectOnFace (int faceId, double x, double y, double z, double out[4]);
bool ProjectOnEdge (int edgeId, double x, double y, double z, double out[4]);

// the same query done the way Magix3D does it (GeomProjectImplementation::_shapeProject: BRepExtrema_DistShapeShape
// between a vertex and the shape); slower, used to check ProjectOnFace / ProjectOnEdge
bool ProjectOnFaceReference (int faceId, double x, double y, double z, double out[4]);
bool ProjectOnEdgeReference (int edgeId, double x, double y, double z, double out[4]);

int FaceCount ();
int EdgeCount ();
void Release ();

}
