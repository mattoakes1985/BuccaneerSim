"""Build the articulated manilov.ap Buccaneer (CC BY 4.0, public/models/CREDITS.md).
Run with Python 3, NumPy and SciPy. Only needed when changing the rig.
Work in metres, right / up / forward, with the model's small yaw removed.
"""
import json
import struct
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree, ConvexHull

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT / "assets/buccaneer-manilov.glb").read_bytes()
length = struct.unpack_from("<I", source, 12)[0]
src = json.loads(source[20:20 + length])
binary = source[28 + length:]
doc = {k: src[k] for k in ("asset", "images", "materials", "samplers", "textures")}
doc["asset"]["generator"] = "BuccaneerSim / build-buccaneer.py"
doc["asset"]["extras"]["changes"] = "Aligned, split, detailed and hinged for animation"
doc.update(nodes=[], meshes=[], bufferViews=[], accessors=[], scenes=[dict(nodes=[0])], scene=0)
blob = bytearray()


def view(data):
    blob.extend(bytes(-len(blob) % 4))
    doc["bufferViews"].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data)))
    blob.extend(data)
    return len(doc["bufferViews"]) - 1


for image in doc["images"]:
    v = src["bufferViews"][image["bufferView"]]
    start = v["byteOffset"]
    image["bufferView"] = view(binary[start:start + v["byteLength"]])


def read(index):
    a = src["accessors"][index]
    v = src["bufferViews"][a["bufferView"]]
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    return np.ndarray((a["count"], width), {5125: "<u4", 5126: "<f4"}[a["componentType"]],
                      binary, v.get("byteOffset", 0) + a.get("byteOffset", 0),
                      (v.get("byteStride", width * 4), 4))


def accessor(data, kind):
    a = dict(bufferView=view(data.tobytes()), count=len(data), type=kind,
             componentType=5123 if kind == "SCALAR" else 5126)
    if kind == "VEC3":
        a.update(min=data.min(0).tolist(), max=data.max(0).tolist())
    doc["accessors"].append(a)
    return len(doc["accessors"]) - 1


# Each vertex carries xyz, normal, uv and RGBA through all the plane cuts.
parts = {}
materials = {}


def import_node(index, parent):
    node = src["nodes"][index]
    matrix = parent @ np.array(node.get("matrix", np.eye(4))).reshape(4, 4).T
    for child in node.get("children", []):
        import_node(child, matrix)
    if "mesh" not in node:
        return
    prim, = src["meshes"][node["mesh"]]["primitives"]
    attrs = prim["attributes"]
    xyz = read(attrs["POSITION"]) @ matrix[:3, :3].T + matrix[:3, 3]
    normals = read(attrs["NORMAL"]) @ np.linalg.inv(matrix[:3, :3])
    data = np.column_stack([xyz, normals, read(attrs["TEXCOORD_0"]), read(attrs["COLOR_0"])])
    faces = read(prim["indices"]).reshape(-1, 3)
    materials[index] = prim["material"]
    if index not in (67, 387, 391):
        parts[index, 0] = data[faces]
        return
    # Reconnect UV seams for labelling only. Preserve all original UVs and normals.
    edges = np.vstack([cKDTree(xyz).query_pairs(.001, output_type="ndarray"),
                       faces[:, :2], faces[:, 1:]])
    graph = coo_matrix((np.ones(len(edges)), edges.T), shape=(len(xyz), len(xyz)))
    count, labels = connected_components(graph, directed=False)
    for group in range(count):
        parts[index, group] = data[faces[labels[faces[:, 0]] == group]]


c = 2 ** -.5
mount = np.array([[-c, 0, -c, 0], [0, 1, 0, -.05], [-c, 0, c, -.75], [0, 0, 0, 1]])
a = np.deg2rad(2)
align = np.array([[np.cos(a), 0, -np.sin(a), .13], [0, 1, 0, 0],
                  [np.sin(a), 0, np.cos(a), 0], [0, 0, 0, 1]])
import_node(0, align @ mount)


def cut(mesh, *planes):
    """Return triangles inside all half-spaces, plus the unselected skin."""
    outside = []
    for x, y, z, offset in planes:
        distance = mesh[:, :, :3] @ [x, y, z] + offset
        inside = distance >= 0
        keep, drop = inside.all(1), ~inside.any(1)
        outside.extend(mesh[drop])
        selected = list(mesh[keep])
        cross = ~(keep | drop)
        for face, ds in zip(mesh[cross], distance[cross]):
            polygons = [[], []]
            for i, d in enumerate(ds):
                before = ds[i - 1]
                if (before >= 0) != (d >= 0):
                    point = face[i - 1] + (face[i] - face[i - 1]) * before / (before - d)
                    for poly in polygons:
                        poly.append(point)
                polygons[int(d >= 0)].append(face[i])
            for poly, target in zip(polygons, [outside, selected]):
                target.extend([poly[0], poly[i - 1], poly[i]] for i in range(2, len(poly)))
        mesh = np.array(selected)
    return mesh, np.array(outside)


nodes = {}
origins = {}
batches = defaultdict(list)
# Babylon's default left-handed glTF loader mirrors X at the imported root.
mirror = np.array([-1, 1, 1])


def joint(name, origin, parent="fixed"):
    origins[name] = np.array(origin)
    nodes[name] = len(doc["nodes"])
    doc["nodes"].append(dict(name=name, children=[],
                             translation=((origins[name] - origins.get(parent, 0)) * mirror).tolist()))
    if parent:
        doc["nodes"][nodes[parent]]["children"].append(nodes[name])


def attach(name, index, *groups):
    for group in groups or [0]:
        batches[name, materials[index]].append(parts.pop((index, group)))


def emit(name, material, pieces):
    triangles = np.concatenate(pieces)
    vertices, inverse = np.unique(triangles.reshape(-1, 12).astype("<f4"), axis=0, return_inverse=True)
    assert len(vertices) < 65536
    vertices[:, :3] = (vertices[:, :3] - origins[name]) * mirror
    vertices[:, 3:6] *= mirror
    vertices[:, 3:6] /= np.linalg.norm(vertices[:, 3:6], axis=1, keepdims=True)
    assert np.isfinite(vertices).all()
    attrs = {attr: accessor(vertices[:, start:end], "VEC" + str(end - start))
             for attr, start, end in [("POSITION", 0, 3), ("NORMAL", 3, 6),
                                      ("TEXCOORD_0", 6, 8), ("COLOR_0", 8, 12)]}
    # Mirroring back to glTF restores the original winding.
    primitive = dict(attributes=attrs, indices=accessor(inverse.flatten().astype("<u2"), "SCALAR"),
                     material=material)
    doc["nodes"][nodes[name]]["children"].append(len(doc["nodes"]))
    doc["nodes"].append(dict(name=f"{name}-skin-{material}", mesh=len(doc["meshes"])))
    doc["meshes"].append(dict(primitives=[primitive]))


# One vertex-coloured material for cut edges, bulkheads, fasteners and linkages.
metal = len(doc["materials"])
doc["materials"].append(dict(name="Hardware", doubleSided=True,
                             pbrMetallicRoughness=dict(metallicFactor=.16, roughnessFactor=.55)))
primer = [.43, .43, .39]
steel = [.26, .28, .28]
recess = [.025, .03, .035]


def panel(name, polygon, color, facing):
    p = np.asarray(polygon)
    faces = np.array([[p[0], p[i - 1], p[i]] for i in range(2, len(p))])
    n = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
    valid = np.linalg.norm(n, axis=1) > 1e-9
    faces, n = faces[valid], n[valid]
    # Output is reflected, so use clockwise winding here.
    reverse = n @ facing > 0
    faces[reverse] = faces[reverse, ::-1]
    n[reverse] *= -1
    data = np.ones((len(faces), 3, 12))
    data[:, :, :3] = faces
    data[:, :, 3:6] = -n[:, None, :]
    data[:, :, 6:8] = 0
    data[:, :, 8:11] = color
    batches[name, metal].append(data)


def rim(mesh, plane):
    xyz = mesh[:, :, :3].reshape(-1, 3)
    direction = np.array(plane[:3])
    p = np.unique(xyz[abs(xyz @ direction + plane[3]) < 1e-6], axis=0)
    return p[ConvexHull(np.delete(p, abs(direction).argmax(), axis=1)).vertices]


def cylinder(name, start, end, radius, color):
    axis = np.subtract(end, start)
    axis = axis / np.linalg.norm(axis)
    u = np.cross(axis, np.eye(3)[abs(axis).argmin()])
    u *= radius / np.linalg.norm(u)
    v = np.cross(axis, u)
    t = np.arange(12)[:, None] * np.pi / 6
    ring = np.cos(t) * u + np.sin(t) * v
    for i, q in enumerate(ring):
        p = ring[i - 1]
        panel(name, [start + p, start + q, end + q, end + p], color, q + p)
    panel(name, start + ring, color, -axis)
    panel(name, end + ring, color, axis)


joint("fixed", (0, 0, 0), None)
joint("tailplane", (0, 2.5, -7.67))
attach("tailplane", 67, 1, 2)
body = parts.pop((67, 0))
# Deepen the two shallow moulded wheel wells inside the nacelles. Keep the
# original lips and the outer skin untouched. These are the roof vertices.
x, y, z = body[:, :, :3].transpose(2, 0, 1)
roof = ((abs(x) > .62) & (abs(x) < 1.62) & (z > -2.18) & (z < -.51)
        & (y > -.50) & (y < -.21))
y[roof] = -.16
nose_roof = (abs(x) < .22) & (z > 3.4) & (z < 5.32) & (y > -1.07) & (y < -.90)
y[nose_roof] = -.37
cone, collar = cut(parts.pop((395, 0)), [0, 0, -1, -8.345])
batches["fixed", materials[395]].append(collar)
panel("fixed", rim(cone, [0, 0, -1, -8.345]), steel, [0, 0, -1])


def surface(name, origin, *planes):
    global body
    joint(name, origin)
    moving, body = cut(body, *planes)
    batches[name, materials[67]].append(moving)
    for plane in planes:
        edge = rim(moving, plane)
        panel(name, edge, steel, -np.array(plane[:3]))
        # The flap/aileron join has two moving ends and no fixed rib.
        if abs(plane[3]) != 3.66:
            panel("fixed", edge, recess, plane[:3])


surface("rudder", (0, .42, -7.574), [0, 1, 0, -.42], [0, -1, 0, 2.31], [0, -.39, -1, -7.41])
# Central jack, sliding crosshead and the two links to the petal clevises.
cylinder("fixed", [0, -.1, -8.33], [0, -.1, -8.56], .096, recess)
joint("crosshead", (0, -.1, -8.65))
cylinder("crosshead", [0, -.1, -8.04], [0, -.1, -8.65], .052, steel)
cylinder("crosshead", [0, -.17, -8.65], [0, -.03, -8.65], .069, recess)
for side, s in [("L", -1), ("R", 1)]:
    link = "link" + side
    joint(link, (0, -.1, -8.65), "crosshead")
    cylinder(link, [0, -.1, -8.65], [0, -.1, -9.15], .038, steel)
    cylinder(link, [0, -.167, -9.15], [0, -.033, -9.15], .045, recess)
    for kind, inner, outer in [("flap", 1.97, 3.66), ("aileron", 3.66, 6.50)]:
        surface(kind + side, (s * inner, -.34 + .013 * inner, -1.84 - .325 * inner),
                [s, 0, 0, -inner], [-s, 0, 0, outer], [-.325 * s, 0, -1, -1.84])
    joint("tailFlap" + side, (.16 * s, 2.58, -8.195), "tailplane")
    attach("tailFlap" + side, 75 if s < 0 else 25)

    petal = "brake" + side
    joint(petal, (.39 * s, -.12, -8.345))
    split = [s, 0, 0, -.004 * s]
    shell, _ = cut(cone, split)
    batches[petal, materials[395]].append(shell)
    boundary = rim(shell, split)
    panel(petal, boundary, primer, [-s, 0, 0])
    # Pressed perimeter flange, tapered at the tail.
    inside = (boundary - boundary.mean(0)) * [1, .90, .96] + boundary.mean(0)
    inside[:, 0] -= s * .014
    for i, point in enumerate(boundary):
        panel(petal, [boundary[i-1], point, inside[i], inside[i-1]], steel, [-s, 0, 0])
    panel(petal, rim(shell, [0, 0, -1, -8.345]), steel, [0, 0, 1])
    # Recessed lightening holes and reinforcement along each inner face.
    for i, z in enumerate(np.linspace(-8.60, -10.46, 10)):
        h = .25 - .14 * (i / 9) ** 3
        radius = .052 - .003 * i
        for y in [-.105 - h, -.105 + h]:
            # The very tip of the petal tapers upwards.
            y += .12 * (i / 9) ** 4
            base = np.array([.004, y, z])
            lip = base - [s * .012, 0, 0]
            cylinder(petal, base, lip, radius + .011, steel)
            cylinder(petal, lip, lip - [s * .005, 0, 0], radius, recess)
    cylinder(petal, [.004, -.1, -8.48], [.004, -.04, -10.34], .022, steel)
    cylinder(petal, [.004, -.1, -8.51], [.004, -.08, -9.2], .046, steel)
    cylinder(petal, [.004, -.1, -8.50], [.004, -.099, -8.59], .068, recess)
    cylinder(petal, [.004, -.082, -9.12], [.004, -.080, -9.19], .060, recess)
    cylinder("fixed", [s * .39, -.32, -8.345], [s * .39, .09, -8.345], .045, steel)

    left = s < 0
    leg, fork = "leg" + side, "fork" + side
    group = 5 if left else 10
    x = -1.65 if left else 1.695
    joint("door" + side, (s * 2.035, -.345, -.60))
    attach("door" + side, 63 if left else 21)
    joint(leg, (x, -.35, -1.02))
    # The attachment above the trunnion stays in the bay when the leg rotates.
    lower, mounting = cut(parts.pop((387, group)), [0, -1, 0, -.35])
    batches[leg, materials[387]].append(lower)
    batches["fixed", materials[387]].append(mounting)
    joint(fork, (x, -1.165, -.80), leg)
    attach(fork, 387, *range(group + 1, group + 5))
    # The original strut was solid and posed at rest. Add a sliding piston
    # and pivot pin so the trailing fork stays attached at full extension.
    cylinder(leg, [x, -.48, -1.01], [x, -.48, -.80], .095, steel)
    piston = "piston" + side
    joint(piston, (x, -.48, -.80), leg)
    cylinder(piston, [x, -.48, -.80], [x, -1.30, -.80], .055, primer)
    cylinder(fork, [x - .171, -1.165, -.80], [x + .171, -1.165, -.80], .06, steel)
    # Default to the 2.48 m parked stance. The player also has live oleo travel.
    doc["nodes"][nodes[fork]]["translation"][1] -= .135
    joint("wheel" + side, (x, -1.868, -1.243), fork)
    attach("wheel" + side, 391, 3 if left else 4)

joint("noseDoor", (.164, -1.155, 5.315))
attach("noseDoor", 59)
joint("noseLeg", (.012, -.91, 5.21))
attach("noseLeg", 387)
joint("noseFork", (.012, -1.59, 5.15), "noseLeg")
attach("noseFork", 387, 1, 2, 3, 4)
cylinder("noseFork", [.012, -1.47, 5.15], [.012, -1.78, 5.15], .055, primer)
cylinder("noseFork", [-.10, -1.73, 5.15], [.124, -1.73, 5.15], .045, steel)
joint("noseWheel", (.018, -2.154, 4.953), "noseFork")
attach("noseWheel", 391, 2)
attach("fixed", 391, 0, 1)  # Cockpit components also use the tyre material.
batches["fixed", materials[67]].append(body)
for index, group in list(parts):
    attach("fixed", index, group)

for (name, material), pieces in batches.items():
    emit(name, material, pieces)
blob.extend(bytes(-len(blob) % 4))
doc["buffers"] = [dict(byteLength=len(blob))]
header = json.dumps(doc, separators=(",", ":"), allow_nan=False).encode()
header += b" " * (-len(header) % 4)
with (ROOT / "public/models/buccaneer-rigged.glb").open("wb") as output:
    output.write(struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(blob), len(header), b"JSON"))
    output.write(header)
    output.write(struct.pack("<I4s", len(blob), b"BIN\0"))
    output.write(blob)
