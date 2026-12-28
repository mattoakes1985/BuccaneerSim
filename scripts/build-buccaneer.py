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


def skin(name, rings, colours, closed=True, material=metal):
    """Smooth strips with vertex shading, batched with the existing hardware."""
    xyz = np.asarray(rings)
    around = (np.roll(xyz, -1, 1) - np.roll(xyz, 1, 1)) if closed else np.gradient(xyz, axis=1)
    normals = np.cross(around, np.gradient(xyz, axis=0))
    data = np.ones((*xyz.shape[:2], 12))
    data[:, :, :3], data[:, :, 3:6] = xyz, normals
    data[:, :, 6:8] = 0
    data[:, :, 8:11] = colours
    n = xyz.shape[1]
    i, j = np.indices((len(rings) - 1, n if closed else n - 1))
    k = (j + 1) % n
    a, b, c, d = data[i, j], data[i+1, j], data[i+1, k], data[i, k]
    batches[name, material].append(np.stack([a, b, c, a, c, d], axis=2).reshape(-1, 3, 12))


def aircrew(offset, eye):
    # The two figures share topology. Keep the seated figures and replace
    # their exposed heads (face, hair, lips, brows and eyes) under the gear.
    for index in range(85, 110, 4):
        parts.pop((index + offset, 0))
    for index in (113, 117, 121, 145, 149, 153, 193, 197, 201, 209, 213, 217, 225, 229):
        cloth = parts.pop((index + offset, 0))
        cloth[:, :, 8:11] = recess if index in (113, 117, 145, 153) else [.105, .129, .078]
        batches["fixed", metal].append(cloth)

    # Elliptical sections in millimetres relative to the eye line.
    def local(x, y, z):
        return eye + np.array([x, y, z]) * .001

    def loft(rows, colour):
        t = np.arange(24) * np.pi / 12
        skin("fixed", [eye + np.column_stack([w*np.sin(t), np.full_like(t, h),
                                               z + r*np.cos(t)]) * .001 for h, w, r, z in rows], colour)

    shell = [.62, .63, .56]
    rubber = [.012, .016, .018]
    olive = [.082, .107, .077]
    loft([(-165, 85, 91, -8), (-106, 112, 121, 7), (-45, 127, 147, 4), (53, 125, 138, 0)], rubber)
    loft([(-77, 126, 108, -29), (-62, 139, 122, -26), (22, 145, 148, -8),
          (72, 134, 143, -5), (107, 113, 123, -7), (136, 79, 92, -10),
          (151, 46, 55, -12), (157, 1, 1, -12)], shell)

    # Wraparound tinted visor, brow seal and a narrow sky reflection.
    t = np.linspace(-1.31, 1.31, 31)
    visor = []
    colours = []
    for height, width, depth, shade in [
            (-53, 137, 152, rubber), (-46, 144, 163, rubber), (-31, 148, 172, [.009, .014, .019]),
            (4, 151, 179, [.013, .021, .028]), (18, 151, 177, [.066, .103, .14]),
            (47, 148, 166, [.035, .054, .068]), (55, 149, 163, rubber), (56, 131, 124, rubber)]:
        y = height + 11*np.cos(2*t)
        visor.append(eye + .001*np.column_stack([width*np.sin(t), y, depth*np.cos(t)]))
        colours.append(shade)
    skin("fixed", visor, np.array(colours)[:, None, :], False)
    # Moulded oxygen mask, retaining straps, visor pivots and hose socket.
    loft([(-152, 22, 20, 124), (-133, 64, 53, 130), (-101, 85, 66, 138),
          (-70, 81, 65, 143), (-47, 60, 51, 151), (-16, 23, 21, 161), (-10, 8, 8, 159)], olive)
    for s in (-1, 1):
        cylinder("fixed", local(s*124, 13, 44), local(s*157, 13, 44), .026, rubber)
        cylinder("fixed", local(s*157, 13, 44), local(s*161, 13, 44), .013, steel)
        for y in (-64, -102):
            cylinder("fixed", local(s*124, -44, 28), local(s*73, y, 145), .009, recess)
        cylinder("fixed", local(s*91, -176, 6), local(s*176, -298, 142), .031, [.23, .23, .14])
    cylinder("fixed", local(0, -98, 183), local(0, -98, 219), .039, rubber)
    cylinder("fixed", local(0, -98, 219), local(0, -98, 224), .027, [.13, .145, .14])
    cylinder("fixed", local(0, -98, 224), local(0, -98, 226), .018, recess)
    rings, shades = [], []
    for i, u in enumerate(np.linspace(0, 1, 37)):
        centre = local(112*u*u, -111 - 233*u, 186 + 67*np.sin(np.pi*u))
        t = -np.arange(10)*np.pi/5
        rings.append(centre + (.021 if i % 2 else .025)*np.column_stack([np.sin(t), 0*t, np.cos(t)]))
        shades.append(rubber if i % 2 else [.078, .084, .072])
    skin("fixed", rings, np.array(shades)[:, None, :])


# The airframe receives direct sun, but the compressor sits inside the duct.
duct = len(doc["materials"])
doc["materials"].append(dict(name="Intake shadow", doubleSided=True,
                             pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=1)))


def fan(side, index):
    # Shaded original blades on the apron. The running fan uses a swept
    # annulus, with wide highlights to prevent spoke aliasing at low fps.
    blades = parts[index, 0]
    blades[:, :, 8:11] *= .14
    xyz = blades[:, :, :3].reshape(-1, 3)
    centre = (xyz.max(0) + xyz.min(0)) / 2
    centre[2] -= .06
    name = "fan" + side
    joint(name, centre)
    t = np.arange(72) * np.pi / 36
    rings, colours = [], []
    for r, light in [(.065, .01), (.105, .038), (.17, .02), (.363, .033),
                     (.44, .029), (.495, .019), (.517, .008)]:
        rings.append(centre + np.column_stack([r*np.sin(t), r*np.cos(t), t*0]))
        streak = 1 + .36*np.sin(3*t + 3*r) + .22*np.cos(9*t + 6*r)
        colours.append((.44 * light * streak[:, None]) * [.88, .96, 1.0])
    skin(name, rings, colours, material=duct)


def rotary_bay(body):
    # Keep the ventral paint and UVs intact. The longitudinal axis lies
    # between the two wheel wells, with the rack on the reverse of the skin.
    door = "bombBay"
    joint(door, (.003, -.905, -.175))
    left, right, aft, fore = -.687, .693, -2.49, 2.14
    planes = [[1, 0, 0, -left], [-1, 0, 0, right], [0, 0, 1, -aft], [0, 0, -1, fore]]
    shell, rest = cut(body, [0, -1, 0, -.745], *planes)
    batches[door, materials[67]].append(shell)
    deck = -.805
    for plane in planes:
        normal = np.array(plane[:3])
        for tri in shell[:, :, :3]:
            edge = tri[abs(tri @ normal + plane[3]) < 1e-6]
            if len(edge) != 2:
                continue
            a, b = edge
            # Separate the turning edge from the stationary dark liner.
            for node, height, colour, direction in [(door, deck, steel, -normal),
                                                     ("fixed", 0, recess, normal)]:
                c, d = b.copy(), a.copy()
                c[1] = d[1] = height
                panel(node, [a, b, c - direction*.003, d - direction*.003], colour, direction)

    panel("fixed", [[left, 0, aft], [right, 0, aft], [right, 0, fore], [left, 0, fore]],
          recess, [0, -1, 0])

    def plate(x, z, width, length, height, colour):
        panel(door, [[x+i*width/2, deck+height, z+j*length/2]
                     for i, j in [(-1,-1), (1,-1), (1,1), (-1,1)]], colour, [0, 1, 0])

    plate(.003, -.175, 1.376, 4.626, 0, primer)
    for z in [-2.39, -.175, 2.04]:
        plate(.003, z, 1.34, .115, .004, steel)
        plate(.003, z, 1.32, .028, .008, recess)
    for side in (-1, 1):
        x = .003 + side*.30
        rail = .003 + side*.608
        cylinder(door, [rail, -.776, -2.36], [rail, -.776, 2.01], .028, steel)
        for z in (-1.28, .93):
            plate(x, z, .43, 1.87, .005, steel)
            plate(x, z, .34, 1.72, .009, recess)
            for dz in (-.4, .4):
                cylinder(door, [x, deck, z+dz], [x, -.733, z+dz], .104, primer)
                plate(rail, z+dz, .112, .092, .06, [.76, .45, .075])
    return rest


joint("fixed", (0, 0, 0), None)
aircrew(0, np.array([.01, .695, 3.29]))
# The front seat's wide head box extended through the helmet. Taper
# its forward projections behind the shell, retaining the seat base.
seat = parts[391, 0][:, :, :3]
z = seat[:, :, 2]
headrest = (seat[:, :, 1] > .5) & (z > 4.17)
z[headrest] = 4.17 + (z[headrest] - 4.17) * .24
aircrew(154, np.array([.01, .623, 4.371]))
fan("L", 11)
fan("R", 5)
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
body = rotary_bay(body)
batches["fixed", materials[67]].append(body)
for index, group in list(parts):
    attach("fixed", index, group)

# Match the existing parked fold hinge, converting its deck-relative height
# to airframe coordinates. The fold cuts across the flap as well as the skin.
for side, s in [("L", -1), ("R", 1)]:
    fold = "wingFold" + side
    flap = "flap" + side
    outer_flap = "outerFlap" + side
    aileron = "aileron" + side
    plane = [s, 0, 0, -2.72]
    joint(fold, (s * 2.72, 2.46 - 2.48, 0))
    joint(outer_flap, origins[flap], fold)
    doc["nodes"][nodes["fixed"]]["children"].remove(nodes[aileron])
    doc["nodes"][nodes[fold]]["children"].append(nodes[aileron])
    doc["nodes"][nodes[aileron]]["translation"] = ((origins[aileron] - origins[fold]) * mirror).tolist()
    for name, outer in [("fixed", fold), (flap, outer_flap)]:
        for material in {mat for part, mat in batches if part == name}:
            inner_pieces = []
            for piece in batches[name, material]:
                moving, fixed = cut(piece, plane)
                if len(fixed):
                    inner_pieces.append(fixed)
                if len(moving):
                    batches[outer, material].append(moving)
                    if material == materials[67]:
                        edge = rim(moving, plane)
                        if len(edge) >= 3:
                            # Recess one face behind the hinge line to avoid
                            # overlapping faces in the extended position.
                            panel(name, edge - [s * .008, 0, 0], recess, [s, 0, 0])
                            panel(outer, edge, steel, [-s, 0, 0])
            batches[name, material] = inner_pieces

for (name, material), pieces in batches.items():
    if pieces:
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
