"""Split propeller blades and undercarriage out of an aircraft's single body mesh, in place.

Usage: python3 scripts/split-aircraft.py shackleton-mr3   (or nimrod-mr2). Needs numpy.
These are already loose pieces in the source meshes, so this only moves triangles between nodes: nothing is
remodelled, and the aircraft looks the same until something turns or hides the new nodes.
Adds prop_front_* and prop_rear_* nodes, whose origins sit on the shaft with the shaft along z, and
gear_left, gear_right and gear_nose nodes, which hold each leg with its wheels and doors.
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np

AIRCRAFT = {
    # Propeller centres: distance out, height, and the point between the two rows.
    # Legs: box (low x, high x, low z, high z) in distance out and position along the fuselage, highest point, and leg centre.
    "shackleton-mr3": {"hubs": {"inner": (3.56, 2.70, 5.22), "outer": (7.96, 3.11, 4.77)},
                       "main": ((2.7, 4.4, -1.6, 1.4), 2.11, (3.56, 2.05, 0)), "nose": ((0, .5, 5.8, 8.05), 2.11, (0, 2.05, 7))},
    "nimrod-mr2": {"hubs": {},
                   "main": ((2.9, 4.6, -1.1, 1.1), 1.85, (4.07, 1.8, 0)), "nose": ((0, .4, 13.2, 14.8), 1.2, (0, 1.15, 14.3))},
}
if len(sys.argv) != 2 or sys.argv[1] not in AIRCRAFT:
    raise SystemExit(f"Name one of: {', '.join(AIRCRAFT)}")
LAYOUT = AIRCRAFT[sys.argv[1]]
MODEL = Path(__file__).resolve().parents[1] / f"public/models/{sys.argv[1]}.glb"
TYPES = {5123: "<u2", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}

raw = MODEL.read_bytes()
size = struct.unpack_from("<I", raw, 12)[0]
gltf = json.loads(raw[20:20 + size])
binary = raw[28 + size:]
if len(gltf["nodes"]) != 1:
    raise SystemExit("Already split: restore the original model first")
views = [binary[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in gltf["bufferViews"]]


def read(index):
    a = gltf["accessors"][index]
    return np.frombuffer(views[a["bufferView"]], TYPES[a["componentType"]]).reshape(-1, WIDTH[a["type"]])


def fill(accessor, data):
    accessor["count"] = len(data)
    if "min" in accessor:
        accessor["min"], accessor["max"] = data.min(0).tolist(), data.max(0).tolist()
    views[accessor["bufferView"]] = data.tobytes()


def add(like, data):
    a = gltf["accessors"][like]
    gltf["bufferViews"].append(dict(gltf["bufferViews"][a["bufferView"]]))
    views.append(b"")
    gltf["accessors"].append({**a, "bufferView": len(views) - 1})
    fill(gltf["accessors"][-1], data)
    return len(gltf["accessors"]) - 1


def pieces(points, faces):
    """Label each face with its loose piece. Vertices split by the exporter count as joined when they share a position."""
    _, weld = np.unique(np.round(points, 4), axis=0, return_inverse=True)
    joined = weld.ravel()[faces]
    piece = np.arange(joined.max() + 1)
    while True:
        low, before = piece[joined].min(1), piece.copy()
        for corner in range(3):
            np.minimum.at(piece, joined[:, corner], low)
        if np.array_equal(before, piece):
            return piece[joined[:, 0]]


def part_of(used):
    """Which moving part a loose piece belongs to, and where that part turns."""
    low, high = used.min(0), used.max(0)
    x, _, z = (low + high) / 2
    side = "left" if x < 0 else "right"
    for place, (out, height, middle) in LAYOUT["hubs"].items():
        reach = np.hypot(used[:, 0] - np.sign(x) * out, used[:, 1] - height).max()
        if 1.8 < reach < 2.2 and high[2] - low[2] < .25 and abs(z - middle) < .3:
            return f"prop_{'front' if z > middle else 'rear'}_{side}_{place}", (np.sign(x) * out, height, z)
    for leg in ("main", "nose"):
        (near, far, aft, fore), top, (out, height, along) = LAYOUT[leg]
        if high[1] < top and low[2] > aft and high[2] < fore and near <= abs(x) < far and np.abs(used[:, 0]).max() < far + .05:
            return ("gear_nose", (0, height, along)) if leg == "nose" else (f"gear_{side}", (np.sign(x) * out, height, along))
    return None


parts = {}
for source in gltf["meshes"][0]["primitives"]:
    arrays = {name: read(i) for name, i in source["attributes"].items()}
    points, faces = arrays["POSITION"], read(source["indices"]).reshape(-1, 3)
    owner = pieces(points, faces)
    moved, found = np.zeros(len(faces), bool), {}
    for p in np.unique(owner):
        mine = owner == p
        part = part_of(points[np.unique(faces[mine])])
        if part:
            moved |= mine
            mask, origins = found.setdefault(part[0], (np.zeros(len(faces), bool), []))
            mask |= mine
            origins.append(part[1])
    for name, (mask, origins) in found.items():
        origin = parts.setdefault(name, (np.mean(origins, 0), len(origins), []))[0]
        used, index = np.unique(faces[mask], return_inverse=True)
        attributes = {key: add(source["attributes"][key], (data[used] - origin).astype("<f4") if key == "POSITION" else data[used])
                      for key, data in arrays.items()}
        parts[name][2].append({**source, "attributes": attributes, "indices": add(source["indices"], index.astype("<u2").reshape(-1, 1))})
    if moved.any():
        used, index = np.unique(faces[~moved], return_inverse=True)
        for name, data in arrays.items():
            fill(gltf["accessors"][source["attributes"][name]], data[used])
        fill(gltf["accessors"][source["indices"]], index.astype("<u2").reshape(-1, 1))

for name, (origin, count, primitives) in sorted(parts.items()):
    if name.startswith("prop_") and count != 3:
        raise SystemExit(f"{name}: expected 3 blades, found {count}")
    gltf["meshes"].append({"name": name, "primitives": primitives})
    gltf["nodes"].append({"name": name, "mesh": len(gltf["meshes"]) - 1, "translation": origin.tolist()})
    gltf["scenes"][0]["nodes"].append(len(gltf["nodes"]) - 1)
if len(parts) != 3 + 4 * len(LAYOUT["hubs"]):
    raise SystemExit(f"Expected two propeller rows per engine and three legs, found {sorted(parts)}")

packed = b""
for view, data in zip(gltf["bufferViews"], views):
    packed += b"\0" * (-len(packed) % 4)
    view["byteOffset"], view["byteLength"] = len(packed), len(data)
    packed += data
packed += b"\0" * (-len(packed) % 4)
gltf["buffers"] = [{"byteLength": len(packed)}]
text = json.dumps(gltf, separators=(",", ":")).encode()
text += b" " * (-len(text) % 4)
MODEL.write_bytes(struct.pack("<4sIIII", b"glTF", 2, 28 + len(text) + len(packed), len(text), 0x4E4F534A) + text
                  + struct.pack("<II", len(packed), 0x004E4942) + packed)
print(", ".join(sorted(parts)))
