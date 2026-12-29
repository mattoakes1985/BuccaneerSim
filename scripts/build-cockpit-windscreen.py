"""Trace the centre windscreen pane in the licensed exterior Buccaneer model.

Run from the repository root with Python 3 and NumPy. The trace is fitted to
the existing pilot cockpit's bow and scuttle. See public/cockpit/README.md.
"""
import json
import struct
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
with (ROOT / "public/models/buccaneer-rigged.glb").open("rb") as stream:
    stream.seek(12)
    size, _ = struct.unpack("<II", stream.read(8))
    source = json.loads(stream.read(size))
    size, _ = struct.unpack("<II", stream.read(8))
    blob = stream.read(size)


def accessor(index, dtype, width):
    item = source["accessors"][index]
    view = source["bufferViews"][item["bufferView"]]
    return np.frombuffer(blob, dtype, item["count"] * width,
                         view.get("byteOffset", 0) + item.get("byteOffset", 0))


node = next(item for item in source["nodes"] if item["name"] == "fixed-skin-1")
glass, = source["meshes"][node["mesh"]]["primitives"]
vertices = accessor(glass["attributes"]["POSITION"], "<f4", 3).reshape(-1, 3)
indices = accessor(glass["indices"], "<u2", 1).reshape(-1, 3)
# Weld texture seams before finding the perimeter of the centre pane.
points, welded = np.unique(vertices.round(5), axis=0, return_inverse=True)
triangles = welded[indices]
connections = defaultdict(set)
for triangle in triangles:
    for i in triangle:
        connections[i].update(triangle)
# The forward-most glazing vertex belongs to the centre pane.
sill = int(np.argmax(points[:, 2]))
pane = set()
pending = [sill]
while pending:
    vertex = pending.pop()
    if vertex not in pane:
        pane.add(vertex)
        pending.extend(connections[vertex] - pane)

edge_counts = Counter()
for a, b, c in triangles:
    if a in pane:
        edge_counts.update(tuple(sorted(edge)) for edge in ((a, b), (b, c), (c, a)))
outline = defaultdict(list)
for (a, b), count in edge_counts.items():
    if count == 1:
        outline[a].append(b)
        outline[b].append(a)
if not outline or any(len(neighbours) != 2 for neighbours in outline.values()):
    raise ValueError("Expected a single closed outline for the centre pane")
crown = max(outline, key=lambda i: points[i, 1])


def trace(next_vertex):
    path = [crown]
    while path[-1] != sill:
        if next_vertex in path:
            raise ValueError("Centre pane outline does not reach the sill")
        path.append(next_vertex)
        next_vertex = next(v for v in outline[next_vertex] if v != path[-2])
    return path


# Retain the model's curve stations, scaled between the cockpit's sill and bow.
bottom, top = points[sill], points[crown]
paths = sorted((trace(neighbour) for neighbour in outline[crown]), key=lambda p: points[p[1], 0])
registered = []
for path in paths:
    registered.append([
        [round(float((x - top[0]) * 1.34 - .032), 5),
         round(float((y - bottom[1]) / (top[1] - bottom[1]) * .593 + .704), 5),
         round(float((z - top[2]) / (bottom[2] - top[2]) * -.884 - 5.815), 5)]
        for x, y, z in points[path]
    ])
output = ROOT / "src/windscreenProfile.ts"
lines = ["// Centre pane perimeter from manilov.ap's Buccaneer, fitted to the cockpit.",
         "// Regenerate with scripts/build-cockpit-windscreen.py.",
         "export const WINDSCREEN_PROFILE: readonly (readonly number[][])[] = ["]
for path in registered:
    lines.append("  [")
    lines.extend(f"    {json.dumps(point)}," for point in path)
    lines.append("  ],")
lines.extend(["];", ""])
output.write_text("\n".join(lines))
