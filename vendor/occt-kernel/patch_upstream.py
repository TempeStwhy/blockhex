#!/usr/bin/env python3
"""Edits the occt-import-js sources (run in the root of its checkout) so that the wasm keeps the B-Rep
shapes on request and exports the exact projection queries of exact-kernel.cpp."""
import io, sys


def sub(path, pairs):
    s = io.open(path, encoding='utf-8', newline='').read()
    crlf = '\r\n' in s
    s = s.replace('\r\n', '\n')
    for a, b in pairs:
        if b in s:
            continue
        assert s.count(a) == 1, (path, a, s.count(a))
        s = s.replace(a, b)
    if crlf:
        s = s.replace('\n', '\r\n')
    io.open(path, 'w', encoding='utf-8', newline='').write(s)


S = 'occt-import-js/src/'
sub(S + 'importer.hpp', [
    ("    virtual void EnumerateTriangles (const std::function<void (int, int, int)>& onTriangle) const = 0;\n};",
     "    virtual void EnumerateTriangles (const std::function<void (int, int, int)>& onTriangle) const = 0;\n\n"
     "    // BlockHex: id of the face in the exact kernel registry, -1 when the face has no B-Rep shape\n"
     "    virtual int RegisterShape () const { return -1; }\n};"),
])
sub(S + 'importer-utils.hpp', [
    ("    virtual void EnumerateTriangles (const std::function<void (int, int, int)>& onTriangle) const override;\n",
     "    virtual void EnumerateTriangles (const std::function<void (int, int, int)>& onTriangle) const override;\n"
     "    virtual int RegisterShape () const override;\n"),
])
sub(S + 'importer-utils.cpp', [
    ('#include "importer-utils.hpp"\n', '#include "importer-utils.hpp"\n#include "exact-kernel.hpp"\n'),
    ("bool OcctFace::HasNormals () const\n",
     "int OcctFace::RegisterShape () const\n{\n    return ExactKernel::RegisterFace (face);\n}\n\nbool OcctFace::HasNormals () const\n"),
])
sub(S + 'js-interface.cpp', [
    ('#include "importer-brep.hpp"\n', '#include "importer-brep.hpp"\n#include "exact-kernel.hpp"\n'),
    ("class HierarchyWriter\n",
     "// BlockHex: set by the import parameter keepShapes\nstatic bool gKeepShapes = false;\n\nclass HierarchyWriter\n"),
    ("                brepFaceArr.set (brepFaceCount, brepFaceObj);\n",
     "                if (gKeepShapes) {\n"
     "                    int shapeId = face.RegisterShape ();\n"
     "                    if (shapeId >= 0) {\n"
     "                        brepFaceObj.set (\"shape\", shapeId);\n"
     "                        brepFaceObj.set (\"type\", ExactKernel::FaceType (shapeId));\n"
     "                        emscripten::val paramArr (emscripten::val::array ());\n"
     "                        int paramCount = 0;\n"
     "                        for (double param : ExactKernel::FaceParams (shapeId)) {\n"
     "                            paramArr.set (paramCount, param);\n"
     "                            paramCount += 1;\n"
     "                        }\n"
     "                        brepFaceObj.set (\"params\", paramArr);\n"
     "                        emscripten::val edgeArr (emscripten::val::array ());\n"
     "                        emscripten::val edgeTypeArr (emscripten::val::array ());\n"
     "                        int edgeCount = 0;\n"
     "                        for (int edgeId : ExactKernel::FaceEdges (shapeId)) {\n"
     "                            edgeArr.set (edgeCount, edgeId);\n"
     "                            edgeTypeArr.set (edgeCount, ExactKernel::EdgeType (edgeId));\n"
     "                            edgeCount += 1;\n"
     "                        }\n"
     "                        brepFaceObj.set (\"edges\", edgeArr);\n"
     "                        brepFaceObj.set (\"edge_types\", edgeTypeArr);\n"
     "                    }\n"
     "                }\n"
     "                brepFaceArr.set (brepFaceCount, brepFaceObj);\n"),
    ("    ImportParams params;\n    if (paramsVal.isUndefined () || paramsVal.isNull ()) {\n        return params;\n    }\n",
     "    ImportParams params;\n    gKeepShapes = false;\n    if (paramsVal.isUndefined () || paramsVal.isNull ()) {\n        return params;\n    }\n\n"
     "    if (paramsVal.hasOwnProperty (\"keepShapes\")) {\n        gKeepShapes = paramsVal[\"keepShapes\"].as<bool> ();\n    }\n"),
    ("EMSCRIPTEN_BINDINGS (occtimportjs)\n{\n",
     "typedef bool (*ProjectFunction) (int, double, double, double, double[4]);\n\n"
     "static emscripten::val Project (ProjectFunction function, int id, double x, double y, double z)\n{\n"
     "    double out[4];\n"
     "    if (!function (id, x, y, z, out)) {\n        return emscripten::val::null ();\n    }\n"
     "    emscripten::val result (emscripten::val::array ());\n"
     "    for (int i = 0; i < 4; i++) {\n        result.set (i, out[i]);\n    }\n"
     "    return result;\n}\n\n"
     "emscripten::val ProjectOnFace (int id, double x, double y, double z) { return Project (&ExactKernel::ProjectOnFace, id, x, y, z); }\n"
     "emscripten::val ProjectOnEdge (int id, double x, double y, double z) { return Project (&ExactKernel::ProjectOnEdge, id, x, y, z); }\n"
     "emscripten::val ProjectOnFaceReference (int id, double x, double y, double z) { return Project (&ExactKernel::ProjectOnFaceReference, id, x, y, z); }\n"
     "emscripten::val ProjectOnEdgeReference (int id, double x, double y, double z) { return Project (&ExactKernel::ProjectOnEdgeReference, id, x, y, z); }\n"
     "void ReleaseShapes () { ExactKernel::Release (); }\n"
     "int ShapeCount () { return ExactKernel::FaceCount () + ExactKernel::EdgeCount (); }\n\n"
     "EMSCRIPTEN_BINDINGS (occtimportjs)\n{\n"
     "    emscripten::function (\"ProjectOnFace\", &ProjectOnFace);\n"
     "    emscripten::function (\"ProjectOnEdge\", &ProjectOnEdge);\n"
     "    emscripten::function (\"ProjectOnFaceReference\", &ProjectOnFaceReference);\n"
     "    emscripten::function (\"ProjectOnEdgeReference\", &ProjectOnEdgeReference);\n"
     "    emscripten::function (\"ReleaseShapes\", &ReleaseShapes);\n"
     "    emscripten::function (\"ShapeCount\", &ShapeCount);\n\n"),
])
print('patched')
