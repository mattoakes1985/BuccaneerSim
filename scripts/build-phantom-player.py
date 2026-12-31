"""Build the player's Phantom from manilov.ap's "F4" (CC BY 4.0).

Bakes the source's 119 meshes into named moving parts with their origins on the hinges: `airframe`,
`stabilator_left/right`, `gear_left/right/nose`, `canopy`, `crew`, `sparrows`, `sidewinders` and `tanks`.
The nose is turned to +Z, the airframe scaled to the FG.1's 38 ft 5 in span, and the ground put at the main wheels.

    python3 -I scripts/build-phantom-player.py
"""
import json
import struct
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets/phantom-manilov.glb"
OUTPUT = ROOT / "public/models/phantom-player.glb"
SPAN = 11.71  # 38 ft 5 in

data = SOURCE.read_bytes()
size = struct.unpack("<I", data[12:16])[0]
gltf = json.loads(data[20:20 + size])
binary = data[28 + size:]
TYPES = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read(index):
    accessor = gltf["accessors"][index]
    view = gltf["bufferViews"][accessor["bufferView"]]
    kind, width = np.dtype(TYPES[accessor["componentType"]]), WIDTH[accessor["type"]]
    start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    stride = view.get("byteStride") or kind.itemsize * width
    if stride == kind.itemsize * width:
        return np.frombuffer(binary, kind, accessor["count"] * width, start).reshape(-1, width)
    return np.stack([np.frombuffer(binary, kind, width, start + i * stride) for i in range(accessor["count"])])


def local(node):
    if "matrix" in node:
        return np.array(node["matrix"], float).reshape(4, 4).T
    x, y, z, w = node.get("rotation", [0, 0, 0, 1])
    turn = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
                     [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
    out = np.eye(4)
    out[:3, :3] = turn * np.array(node.get("scale", [1, 1, 1]))
    out[:3, 3] = node.get("translation", [0, 0, 0])
    return out


def pieces():
    out = []

    def walk(index, parent):
        node = gltf["nodes"][index]
        world = parent @ local(node)
        if "mesh" in node:
            for primitive in gltf["meshes"][node["mesh"]]["primitives"]:
                at = primitive["attributes"]
                position = read(at["POSITION"]) @ world[:3, :3].T + world[:3, 3]
                normal = read(at["NORMAL"]) @ np.linalg.inv(world[:3, :3])
                normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
                faces = read(primitive["indices"]).reshape(-1, 3).astype(np.uint32)
                if np.linalg.det(world[:3, :3]) < 0:
                    faces = faces[:, ::-1]
                uv = read(at["TEXCOORD_0"]) if "TEXCOORD_0" in at else np.zeros((len(position), 2), np.float32)
                out.append([node["name"].removesuffix("-FACES"), primitive["material"], position, normal, uv, faces])
        for child in node.get("children", []):
            walk(child, world)

    for root in gltf["scenes"][gltf.get("scene", 0)]["nodes"]:
        walk(root, np.eye(4))
    return out


parts = pieces()


def middle(name):
    points = np.concatenate([p[2] for p in parts if p[0] == name])
    return (points.min(0) + points.max(0)) / 2


# The line between the main wheels is square to the fuselage; its middle is on the centreline.
left_wheel, right_wheel = middle("Torus04"), middle("Torus05")
centre = (left_wheel + right_wheel) / 2
across = left_wheel - right_wheel
across[1] = 0
across /= np.linalg.norm(across)
up = np.array([0, 1.0, 0])
ahead = np.cross(across, up)
if ahead @ (middle("Torus01") - centre) < 0:
    ahead, across = -ahead, -across
turn = np.stack([np.cross(up, ahead), up, ahead])  # rows: glTF x, y, z with the nose at +Z
for part in parts:
    part[2] = (part[2] - centre) @ turn.T
    part[3] = part[3] @ turn.T
everything = np.concatenate([p[2] for p in parts])
width = everything[:, 0].max() - everything[:, 0].min()
scale = SPAN / width
ground = min(p[2][:, 1].min() for p in parts if p[0] in ("Torus04", "Torus05"))
for part in parts:
    part[2] = (part[2] - [0, ground, 0]) * scale

NOSE_LEG = {"Torus01", "Torus02", *[f"Cylinder{n:02}" for n in (4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17)],
            "Line02", "Line03", "Line04", "Cylinder22", "Cylinder23", "Cylinder32", "Cylinder47", "Cylinder39", "Box16",
            "steklo", "stvorka_nos", "Object01"}
MAIN_LEG = {"Torus04", "Torus05", *[f"Cylinder{n}" for n in (*range(40, 47), *range(58, 65))], "stvork_gl", "stvork_gl01",
            "ChamferBox08", "ChamferBox14"}


def group(name, points):
    side = "left" if points[:, 0].mean() > 0 else "right"  # nose +Z, up +Y: glTF +X is the left wing
    if name in NOSE_LEG:
        return "gear_nose"
    if name in MAIN_LEG:
        return "gear_" + side
    if name in ("kr_C04", "kr_C05"):
        return "stabilator_" + side
    if name.startswith("air_"):
        return "sidewinders"
    if name in ("Cylinder48", "Cylinder55", "Cylinder56", "Cylinder57"):
        return "sparrows"
    if name in ("Capsule01", "Capsule02", "Cylinder27"):
        return "tanks"
    if name.startswith(("PIROT", "PILOT")):
        return "crew"
    if name.startswith("kab"):
        return "canopy"
    return "airframe"


merged = defaultdict(list)
for part in parts:
    merged[group(part[0], part[2])].append(part)

chunks, views, accessors = [], [], []
length = 0


def view(raw):
    global length
    views.append({"buffer": 0, "byteOffset": length, "byteLength": len(raw)})
    raw += b"\0" * (-len(raw) % 4)
    chunks.append(raw)
    length += len(raw)
    return len(views) - 1


def accessor(array, kind, component, bounds=False):
    entry = {"bufferView": view(array.tobytes()), "componentType": component, "count": len(array), "type": kind}
    if bounds:
        entry |= {"min": array.min(0).tolist(), "max": array.max(0).tolist()}
    accessors.append(entry)
    return len(accessors) - 1


# Hinges: legs at their upper ends, tailplanes on their pivots about two fifths of the way back along the root.
def hinge(name, points):
    low, high = points.min(0), points.max(0)
    if name.startswith("gear_"):
        return np.array([(low[0] + high[0]) / 2, high[1], (low[2] + high[2]) / 2])
    if name.startswith("stabilator_"):
        inner = points[np.abs(points[:, 0]) < np.abs(points[:, 0]).min() + .15]
        return np.array([0, inner[:, 1].mean(), inner[:, 2].max() - .5 * np.ptp(inner[:, 2])])
    return np.zeros(3)


nodes, meshes = [], []
for name, members in sorted(merged.items()):
    origin = hinge(name, np.concatenate([m[2] for m in members]))
    primitives = []
    for material in sorted({m[1] for m in members}):
        same = [m for m in members if m[1] == material]
        starts = np.cumsum([0] + [len(m[2]) for m in same[:-1]])
        primitives.append({"attributes": {
            "POSITION": accessor((np.concatenate([m[2] for m in same]) - origin).astype(np.float32), "VEC3", 5126, True),
            "NORMAL": accessor(np.concatenate([m[3] for m in same]).astype(np.float32), "VEC3", 5126),
            "TEXCOORD_0": accessor(np.concatenate([m[4] for m in same]).astype(np.float32), "VEC2", 5126)},
            "indices": accessor(np.concatenate([m[5] + s for m, s in zip(same, starts)]).ravel().astype(np.uint32), "SCALAR", 5125),
            "material": material})
    meshes.append({"name": name, "primitives": primitives})
    nodes.append({"name": name, "mesh": len(meshes) - 1, "translation": origin.round(4).tolist()})

images = []
for image in gltf["images"]:
    source = gltf["bufferViews"][image["bufferView"]]
    start = source.get("byteOffset", 0)
    images.append({"mimeType": image["mimeType"], "bufferView": view(binary[start:start + source["byteLength"]])})
extras = gltf["asset"]["extras"] | {"modifications": "Meshes merged into named moving parts, nose turned to +Z, scaled to an 11.71 m span, "
                                    "ground at the main wheels. scripts/build-phantom-player.py."}
document = {"asset": {"version": "2.0", "generator": "scripts/build-phantom-player.py", "extras": extras},
            "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes, "materials": gltf["materials"],
            "textures": gltf["textures"], "samplers": gltf["samplers"], "images": images, "accessors": accessors, "bufferViews": views,
            "buffers": [{"byteLength": length}]}
head = json.dumps(document, separators=(",", ":")).encode()
head += b" " * (-len(head) % 4)
body = b"".join(chunks)
OUTPUT.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(body)) + struct.pack("<I4s", len(head), b"JSON") + head
                   + struct.pack("<I4s", len(body), b"BIN\0") + body)
