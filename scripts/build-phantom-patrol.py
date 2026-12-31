"""Cut and rig the andertan Phantom. Run with Python 3, NumPy, SciPy and Pillow.

Coordinates are in the aligned glTF space (+Z nose, +Y up). The component
numbers identify welded islands in this particular source GLB. Welding is
only for identification: the original normals, UV seams and paint survive.
"""
from collections import defaultdict
from io import BytesIO
import json
from pathlib import Path
import struct

import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import ConvexHull, cKDTree

from phantom_livery import chip_uv, paint_texture, side_uv, tank_uv, wing_uv

PYLON_SHIFT = .15  # metres
ROOT = Path(__file__).resolve().parents[1]
source = (ROOT / "assets/phantom-andertan-aligned.glb").read_bytes()
length = struct.unpack_from("<I", source, 12)[0]
original = json.loads(source[20:20 + length])
binary = source[28 + length:]
doc = {key: original[key] for key in ("asset", "extensionsUsed", "images", "materials", "samplers", "textures")}
doc["asset"]["generator"] = "BuccaneerSim / build-phantom-patrol.py"
doc["asset"]["extras"]["modifications"] += (
    " Split and articulated the flight surfaces, folded wing tips and tailhook. "
    "Built the landing gear, bays, doors and speed brakes. Removed the bombs and moved the inboard pylons forward of the wheel wells. "
    "Repainted in the 1973 Royal Navy 892 NAS scheme of Phantom FG.1 XT869 / R-002."
)
doc.update(nodes=[], meshes=[], bufferViews=[], accessors=[], scenes=[dict(nodes=[0])], scene=0)
blob = bytearray()
parts = {}
batches = defaultdict(list)
joints = {}
origins = {}


def buffer_view(data):
    blob.extend(bytes(-len(blob) % 4))
    doc["bufferViews"].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data)))
    blob.extend(data)
    return len(doc["bufferViews"]) - 1


pictures = []
for image in doc["images"]:
    entry = original["bufferViews"][image["bufferView"]]
    start = entry["byteOffset"]
    pictures.append((binary[start:start + entry["byteLength"]], image["mimeType"]))


def read(index):
    accessor = original["accessors"][index]
    entry = original["bufferViews"][accessor["bufferView"]]
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[accessor["type"]]
    dtype = np.dtype({5123: "<u2", 5125: "<u4", 5126: "<f4"}[accessor["componentType"]])
    return np.ndarray(
        (accessor["count"], width), dtype, binary,
        entry.get("byteOffset", 0) + accessor.get("byteOffset", 0),
        (entry.get("byteStride", width * dtype.itemsize), dtype.itemsize),
    )


def import_node(index, transform):
    node = original["nodes"][index]
    transform = transform @ np.array(node.get("matrix", np.eye(4))).reshape(4, 4).T
    for child in node.get("children", []):
        import_node(child, transform)
    if "mesh" not in node:
        return
    mesh = node["mesh"]
    primitive, = original["meshes"][mesh]["primitives"]
    attrs = primitive["attributes"]
    linear = transform[:3, :3]
    xyz = read(attrs["POSITION"]) @ linear.T + transform[:3, 3]
    normals = read(attrs["NORMAL"]) @ np.linalg.inv(linear)
    vertices = np.column_stack([xyz, normals, read(attrs["TEXCOORD_0"])])
    faces = read(primitive["indices"]).reshape(-1, 3)
    seam_pairs = cKDTree(xyz).query_pairs(.0002, output_type="ndarray")
    edges = np.vstack([seam_pairs, faces[:, :2], faces[:, 1:]])
    graph = coo_matrix((np.ones(len(edges)), edges.T), shape=(len(xyz), len(xyz)))
    _, labels = connected_components(graph, directed=False)
    for island in np.unique(labels[faces[:, 0]]):
        parts[mesh, island] = (primitive["material"], vertices[faces[labels[faces[:, 0]] == island]])


def joint(name, point, parent="phantom"):
    origins[name] = np.array(point)
    node = dict(name=name, children=[], translation=(origins[name] - origins.get(parent, 0)).tolist())
    joints[name] = len(doc["nodes"])
    if parent:
        doc["nodes"][joints[parent]]["children"].append(joints[name])
    doc["nodes"].append(node)


def attach(name, key):
    material, triangles = parts.pop(key)
    batches[name, material].append(triangles)


def clip(triangles, planes):
    """Partition triangle skin, interpolating the paint and normals at each cut."""
    remaining = []
    for plane in planes:
        distance = triangles[:, :, :3] @ plane[:3] + plane[3]
        inside = distance >= -1e-8
        keep, drop = inside.all(axis=1), ~inside.any(axis=1)
        remaining.extend(triangles[drop])
        selected = list(triangles[keep])
        crossing = ~(keep | drop)
        for face, ds, flags in zip(triangles[crossing], distance[crossing], inside[crossing]):
            polygons = [[], []]
            for i in range(3):
                j = i - 1
                if flags[i] != flags[j]:
                    point = face[j] + (face[i] - face[j]) * np.clip(ds[j] / (ds[j] - ds[i]), 0, 1)
                    for polygon in polygons:
                        polygon.append(point)
                polygons[int(flags[i])].append(face[i])
            for polygon, output in zip(polygons, (remaining, selected)):
                output.extend([polygon[0], polygon[i - 1], polygon[i]] for i in range(2, len(polygon)))
        triangles = np.asarray(selected).reshape(-1, 3, 8)
    return triangles, np.asarray(remaining).reshape(-1, 3, 8)


def apply_livery():
    material = len(doc["materials"])
    texture = len(doc["textures"])
    doc["materials"].append(dict(name="XT869 / R-002 · 892 NAS · 1973", doubleSided=True,
                                 pbrMetallicRoughness=dict(baseColorTexture=dict(index=texture),
                                                           metallicFactor=.05, roughnessFactor=.43)))
    doc["textures"].append(dict(sampler=0, source=len(pictures)))
    pictures.append((paint_texture(), "image/png"))

    sides = {(0, island) for island in (0, 1, 6, 12, 19, 38, 39, 40, 41, 63, 65, 101)}
    sides |= {(3, 1), (4, 0), (4, 2), (4, 5)}
    tanks = {(0, 5), (0, 16), (4, 4), (4, 8)}
    for key in sides | tanks | {(0, 2), (0, 13), (4, 3), (4, 7), (2, 16), (2, 69)}:
        _, skin = parts[key]
        if key in sides:
            left, right = clip(skin, [(1, 0, 0, 0)])
            left[..., 6:] = side_uv(left, 1)
            right[..., 6:] = side_uv(right, -1)
            skin = np.concatenate([left, right])
        elif key in tanks:
            skin[..., 6:] = tank_uv(skin)
        else:
            skin[..., 6:] = wing_uv(skin, key[0] == 0)
        parts[key] = material, skin

    # The stabilator is bare metal by the exhaust and painted on its outer panel.
    for key in ((0, 36), (0, 78), (4, 1), (4, 6)):
        _, skin = parts[key]
        sign = np.sign(skin[..., 0].mean())
        outer, inner = clip(skin, [(sign, 0, 0, -1.76)])
        upper = outer[..., 4].mean(axis=1) > 0
        inner[..., 6:] = chip_uv("metal")
        outer[upper, :, 6:] = chip_uv("grey")
        outer[~upper, :, 6:] = chip_uv("white")
        parts[key] = material, np.concatenate([inner, outer])

    for key, colour in [((0, 37), "metal"), ((0, 79), "metal"), ((0, 64), "white"), ((21, 0), "white")]:
        _, skin = parts[key]
        skin[..., 6:] = chip_uv(colour)
        parts[key] = material, skin


def hardware(name, colour, metallic=0):
    index = len(doc["materials"])
    doc["materials"].append(dict(name=name, doubleSided=True, pbrMetallicRoughness=dict(
        baseColorFactor=[*colour, 1], metallicFactor=metallic, roughnessFactor=.72,
    )))
    return index


edge = hardware("Control surface spars and door liners", [.29, .30, .27], .15)
well = hardware("Recessed bay walls", [.075, .081, .071])
strut = hardware("Painted undercarriage", [.56, .55, .48], .12)
chrome = hardware("Oleo pistons and pins", [.36, .39, .41], .62)
tyre = hardware("Tyre rubber", [.025, .026, .028])
hub = hardware("Cast wheel hubs", [.22, .23, .22], .22)


def solid(name, material, triangles):
    triangles = np.asarray(triangles).reshape(-1, 3, 3)
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    sizes = np.linalg.norm(normals, axis=1)
    valid = sizes > 1e-8
    normals = normals[valid] / sizes[valid, None]
    vertices = np.concatenate([triangles[valid], np.repeat(normals[:, None, :], 3, axis=1),
                               np.zeros((sum(valid), 3, 2))], axis=2)
    if len(vertices):
        batches[name, material].append(vertices)


def panel(name, material, polygon):
    solid(name, material, [[polygon[0], polygon[i - 1], polygon[i]] for i in range(2, len(polygon))])


def cap(name, skin, plane):
    xyz = skin[:, :, :3].reshape(-1, 3)
    points = np.unique(xyz[np.abs(xyz @ plane[:3] + plane[3]) < 2e-6].round(6), axis=0)
    if len(points) < 3:
        return
    centered = points - points.mean(axis=0)
    _, values, axes = np.linalg.svd(centered, full_matrices=False)
    if values[1] > 1e-5:
        outline = points[ConvexHull(centered @ axes[:2].T).vertices]
        panel(name, edge, outline)


def extract(name, keys, planes, close=True):
    pieces = []
    for key in keys:
        material, skin = parts[key]
        moving, fixed = clip(skin, planes)
        parts[key] = (material, fixed)
        if len(moving):
            pieces.append(moving)
            batches[name, material].append(moving)
    assert pieces, name
    skin = np.concatenate(pieces)
    if close:
        for plane in planes:
            cap(name, skin, plane)
    return skin


def boundary(skin):
    points, indices = np.unique(skin[:, :, :3].reshape(-1, 3).round(6), axis=0, return_inverse=True)
    faces = indices.reshape(-1, 3)
    edges = np.vstack([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges, counts = np.unique(np.sort(edges, axis=1), axis=0, return_counts=True)
    return points[edges[counts == 1]]


def backed_skin(name, skin, offset, material):
    xyz = skin[:, :, :3]
    solid(name, material, xyz[:, ::-1] + offset)
    for a, b in boundary(skin):
        panel(name, material, [a, b, b + offset, a + offset])


def cylinder(name, material, start, end, radii, segments=16):
    start, end = np.array(start), np.array(end)
    axis = end - start
    axis /= np.linalg.norm(axis)
    reference = np.eye(3)[np.argmin(np.abs(axis))]
    u = np.cross(axis, reference)
    u /= np.linalg.norm(u)
    v = np.cross(axis, u)
    angles = np.arange(segments) * (2 * np.pi / segments)
    ring = np.cos(angles[:, None]) * u + np.sin(angles[:, None]) * v
    rings = [point + radius * ring for point, radius in zip((start, end), radii)]
    a, b = rings
    faces = []
    for i in range(segments):
        j = (i + 1) % segments
        faces.extend([[a[i], a[j], b[j]], [a[i], b[j], b[i]], [start, a[j], a[i]], [end, b[i], b[j]]])
    solid(name, material, faces)


def wheel(name, x, y, z, radius, width):
    # Rounded tyre shoulders, recessed hubs and an axle cap.
    for start, end, inner, outer in [(-.5, -.33, .85, 1), (-.33, .33, 1, 1), (.33, .5, 1, .85)]:
        cylinder(name, tyre, [x + width * start, y, z], [x + width * end, y, z],
                 (radius * inner, radius * outer), 24)
    for sign in (-1, 1):
        cylinder(name, hub, [x + sign * width * .495, y, z], [x + sign * width * .53, y, z],
                 (radius * .55, radius * .51))
        cylinder(name, chrome, [x + sign * width * .53, y, z], [x + sign * width * .59, y, z],
                 (radius * .18, radius * .16))


def store(key):
    """The node that a hanging part belongs to: None for the aircraft itself, "" for a bomb or its rack.

    Judged by where the part is, in the finished model's metres.
    """
    mesh, _ = key
    if mesh in (21,):
        return "tanks"
    if mesh not in (0, 2, 4, 5, 15, 16, 17, 18, 19, 20):
        return None
    xyz = parts[key][1][:, :, :3].reshape(-1, 3) * scale + rest
    low, high = xyz.min(axis=0), xyz.max(axis=0)
    inner, outer = np.abs(xyz[:, 0]).min(), np.abs(xyz[:, 0]).max()
    if high[1] < 1.7 and (inner > 3 and outer < 3.8 or mesh in (5, 16, 20) and outer < .1):
        return "tanks"
    if inner > 1.47 and outer < 2.73 and high[1] < 1.67:
        if high[1] < 1.1 or low[1] < .97:
            return ""
        return "sidewinders" if mesh in (2, 17, 18, 19) or mesh == 0 and high[1] < 1.4 else "pylons"
    for x, start, end in [(.50, 1.63, 4.62), (.92, -2.85, .14)]:
        if inner > x - .37 and outer < x + .37 and high[1] < 1.8 and low[2] > start and high[2] < end:
            return "sparrows"
    return None


def trailing(s, inner, outer, slope, chord):
    return [(s, 0, 0, -inner), (-s, 0, 0, outer), (-slope * s, 0, -1, chord)]


import_node(original["scenes"][original["scene"]]["nodes"][0], np.eye(4))
apply_livery()
joint("phantom", (0, 0, 0), "")
# Match the sortie's ground reference and the published span. The tyres reach
# y=-.43 in the cutting frame. The main axles stand .75 m behind the origin.
scale = 11.77 / 13.82992649
doc["nodes"][0].update(scale=[scale] * 3, translation=[0, .43 * scale, .55 * scale])
rest = np.array(doc["nodes"][0]["translation"])
for name in ("tanks", "pylons", "sidewinders", "sparrows"):
    joint(name, (0, 0, 0))
for key in list(parts):
    name = store(key)
    if name == "":
        del parts[key]
    elif name:
        # The source's inboard pylons stand where the wheel wells are cut.
        if name in ("pylons", "sidewinders"):
            parts[key][1][:, :, 2] += PYLON_SHIFT / scale
        attach(name, key)

joint("rudder", (0, 3.57, -8.91))
extract("rudder", [(0, 0), (4, 2), (2, 15)], [(0, 1, 0, -3.57), (0, -.18, -1, -8.267)])
attach("rudder", (0, 39))

joint("stabilator", (0, 3.12, -8.43))
for key in [(0, 36), (0, 78), (4, 1), (4, 6)]:
    attach("stabilator", key)

joint("hook", (0, 1.56, -5.64))
attach("hook", (0, 64))
cylinder("phantom", chrome, [-.105, 1.56, -5.64], [.105, 1.56, -5.64], (.072, .072))

for side, s, upper, lower, seam in [("L", 1, 13, 7, 69), ("R", -1, 2, 3, 16)]:
    # glTF is right handed: +X is aircraft left for a +Z nose.
    wing = [(0, upper), (4, lower)]
    flap = "flap" + side
    joint(flap, (s * 1.47, 1.58, -2.70))
    extract(flap, wing, trailing(s, 1.47, 3.13, .275, -2.296))

    aileron = "aileron" + side
    joint(aileron, (s * 3.13, 1.55, -3.16))
    extract(aileron, wing, trailing(s, 3.13, 4.80, .275, -2.30))

    lead = "leadingFlap" + side
    joint(lead, (s * 2.15, 1.58, 2.12))
    extract(lead, wing, [(s, 0, 0, -2.15), (-s, 0, 0, 4.80), (1.27 * s, 0, 1, -4.85)])

    spoiler = "spoiler" + side
    joint(spoiler, (s * 3.20, 1.66, -2.40))
    skin = extract(spoiler, [wing[0]], [(s, 0, 0, -3.20), (-s, 0, 0, 4.68),
                   (.275 * s, 0, 1, 1.96), (-.275 * s, 0, -1, -1.52)], close=False)
    backed_skin(spoiler, skin, np.array([0, -.022, 0]), edge)
    backed_skin("phantom", skin, np.array([0, -.047, 0]), well)

    fold = "fold" + side
    joint(fold, (s * 4.808, 1.55, -2.42))
    extract(fold, wing, [(s, 0, 0, -4.808)])
    attach(fold, (2, seam))
    tip = "tipFlap" + side
    joint(tip, (s * 4.84, 1.55, -.91), fold)
    # The dogtooth leads the outer panel. Only its narrow leading edge droops.
    for material in {parts[key][0] for key in wing}:
        skins = batches[fold, material]
        moving, fixed = clip(np.concatenate(skins), [(s, 0, 0, -4.84), (-s, 0, 0, 6.66),
                                                     (1.36 * s, 0, 1, -5.67)])
        assert len(moving), tip
        batches[fold, material] = [fixed]
        batches[tip, material] = [moving]
    tip_skin = np.concatenate([batch[0] for (name, _), batch in batches.items() if name == tip])
    cap(tip, tip_skin, (1.36 * s, 0, 1, -5.67))
    cap(fold, tip_skin, (1.36 * s, 0, 1, -5.67))

    # Main bay cut into the underside only. The inboard panel covers the wheel
    # well; the outboard panel clears the strut during its inward swing.
    door_planes = [(s, 0, 0, -1.52), (-s, 0, 0, 3.57), (0, 0, 1, 2.13), (0, 0, -1, -1.04)]
    inner_door, outer_door = "mainDoorInner" + side, "mainDoorOuter" + side
    joint(inner_door, (s * 1.52, 1.39, -1.4))
    joint(outer_door, (s * 3.57, 1.44, -1.4))
    for door, split in [(inner_door, (-s, 0, 0, 2.70)), (outer_door, (s, 0, 0, -2.70))]:
        skin = extract(door, [wing[1]], [*door_planes, split], close=False)
        backed_skin(door, skin, np.array([0, .025, 0]), edge)
        backed_skin("phantom", skin, np.array([0, .14, 0]), well)

    brake = "brake" + side
    joint(brake, (s * 2.16, 1.41, -2.17))
    skin = extract(brake, [wing[1]], [(s, 0, 0, -2.16), (-s, 0, 0, 3.26),
                   (0, 0, -1, -2.17), (.275 * s, 0, 1, 2.25)], close=False)
    backed_skin(brake, skin, np.array([0, .032, 0]), edge)
    backed_skin("phantom", skin, np.array([0, .075, 0]), well)

    leg = "mainGear" + side
    # The hinge height and slim leg keep the stowed gear between the wing skins.
    joint(leg, (s * 3.41, 1.52, -1.43))
    top, middle, axle = (s * 3.41, 1.49, -1.43), (s * 3.39, .50, -1.43), (s * 3.37, -.00, -1.43)
    cylinder(leg, strut, top, middle, (.085, .085))
    cylinder(leg, chrome, middle, axle, (.073, .069))
    cylinder(leg, strut, [s * 3.35, 1.35, -1.44], [s * 3.29, .48, -1.28], (.072, .046))
    cylinder(leg, strut, [s * 3.28, .50, -1.28], axle, (.051, .068))
    cylinder(leg, chrome, [s * 3.24, 0, -1.43], [s * 3.51, 0, -1.43], (.10, .10))
    wheel(leg, s * 3.37, 0, -1.43, .43, .245)

    nose_door = "noseDoor" + side
    joint(nose_door, (s * .39, 1.31, 6.0))
    skin = extract(nose_door, [(0, 0)], [(s, 0, 0, 0), (-s, 0, 0, .39),
                   (0, 0, 1, -4.7), (0, 0, -1, 7.15), (0, -1, 0, 1.54)], close=False)
    backed_skin(nose_door, skin, np.array([0, .025, 0]), edge)
    backed_skin("phantom", skin, np.array([0, .72, 0]), well)

joint("noseGear", (0, 1.68, 6.82))
cylinder("noseGear", strut, [0, 1.68, 6.82], [0, .38, 6.82], (.102, .102))
cylinder("noseGear", chrome, [0, .42, 6.82], [0, -.13, 6.82], (.067, .067))
cylinder("noseGear", strut, [0, 1.29, 6.97], [0, .44, 7.07], (.054, .042))
cylinder("noseGear", strut, [0, .44, 7.07], [0, .08, 6.85], (.047, .058))
cylinder("noseGear", chrome, [-.23, -.13, 6.82], [.23, -.13, 6.82], (.072, .072))
for s in (-1, 1):
    wheel("noseGear", s * .155, -.13, 6.82, .30, .135)

# The standalone GLB also opens in the clean pose. Babylon replaces these
# rotations with the current actuator pose when its patrol view binds.
for name, axis, sign in [("noseGear", 0, 1), ("mainGearL", 2, -1), ("mainGearR", 2, 1)]:
    rotation = [0, 0, 0, 2 ** -.5]
    rotation[axis] = sign * 2 ** -.5
    doc["nodes"][joints[name]]["rotation"] = rotation

for key in parts.copy():
    if len(parts[key][1]):
        attach("phantom", key)


def accessor(data, kind, component):
    result = dict(bufferView=buffer_view(data.tobytes()), count=len(data), type=kind, componentType=component)
    if kind == "VEC3":
        result.update(min=data.min(0).tolist(), max=data.max(0).tolist())
    doc["accessors"].append(result)
    return len(doc["accessors"]) - 1


for (name, material), pieces in batches.items():
    all_faces = np.concatenate(pieces).astype("<f4")
    xyz = all_faces[:, :, :3]
    area = np.linalg.norm(np.cross(xyz[:, 1] - xyz[:, 0], xyz[:, 2] - xyz[:, 0]), axis=1)
    vertices, inverse = np.unique(all_faces[area > 1e-9].reshape(-1, 8), axis=0, return_inverse=True)
    if not len(vertices):
        continue
    vertices[:, :3] -= origins[name]
    vertices[:, 3:6] /= np.linalg.norm(vertices[:, 3:6], axis=1, keepdims=True)
    assert np.isfinite(vertices).all()
    indices = inverse.astype("<u2" if len(vertices) <= 65536 else "<u4")
    primitive = dict(attributes={
        "POSITION": accessor(vertices[:, :3], "VEC3", 5126),
        "NORMAL": accessor(vertices[:, 3:6], "VEC3", 5126),
        "TEXCOORD_0": accessor(vertices[:, 6:], "VEC2", 5126),
    }, indices=accessor(indices, "SCALAR", 5123 if indices.itemsize == 2 else 5125), material=material)
    doc["nodes"][joints[name]]["children"].append(len(doc["nodes"]))
    doc["nodes"].append(dict(name=f"{name}-skin-{material}", mesh=len(doc["meshes"])))
    doc["meshes"].append(dict(primitives=[primitive]))

# Only pictures that something wears are packed. The missiles' share of one 4096-pixel sheet is a few small bands.
worn = {material for _, material in batches}
textures = []
doc["images"] = []
for index, material in enumerate(doc["materials"]):
    slot = material.get("pbrMetallicRoughness", {})
    if "baseColorTexture" not in slot:
        continue
    if index not in worn:
        del slot["baseColorTexture"]
        continue
    texture = slot["baseColorTexture"]["index"]
    if texture not in textures:
        textures.append(texture)
        data, mime = pictures[doc["textures"][texture]["source"]]
        picture = Image.open(BytesIO(data))
        if picture.width > 2048:
            packed = BytesIO()
            picture.convert("RGB").resize((1024, 1024 * picture.height // picture.width), Image.Resampling.LANCZOS).save(packed, "JPEG", quality=88)
            data = packed.getvalue()
        doc["images"].append(dict(bufferView=buffer_view(data), mimeType=mime))
    slot["baseColorTexture"]["index"] = textures.index(texture)
doc["textures"] = [dict(doc["textures"][texture], source=i) for i, texture in enumerate(textures)]

blob.extend(bytes(-len(blob) % 4))
doc["buffers"] = [dict(byteLength=len(blob))]
encoded = json.dumps(doc, separators=(",", ":")).encode()
encoded += b" " * (-len(encoded) % 4)
target = ROOT / "public/models/phantom-patrol.glb"
target.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(encoded) + len(blob))
                   + struct.pack("<I4s", len(encoded), b"JSON") + encoded
                   + struct.pack("<I4s", len(blob), b"BIN\x00") + blob)
print(f"{target.name}: {len(joints)} joints, {len(doc['meshes'])} meshes, {target.stat().st_size:,} bytes")
