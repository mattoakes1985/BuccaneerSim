"""Split the Shackleton's propeller blades out of its single body mesh, in place, so they can turn.

Python 3 with numpy. Every blade is already a loose piece in the source mesh, so this only moves triangles between
nodes: nothing is remodelled, and the aircraft looks the same until something turns the new nodes.
Adds prop_front_* and prop_rear_* nodes whose origins sit on the shaft, with the shaft along z.
"""
import json
import struct
from pathlib import Path

import numpy as np

MODEL = Path(__file__).resolve().parents[1] / "public/models/shackleton-mr3.glb"
HUBS = {"inner": (3.56, 2.70), "outer": (7.96, 3.11)}  # Spinner centrelines: distance out, height.
RADIUS, BLADES_PER_ROW = 2.2, 3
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


source = gltf["meshes"][0]["primitives"][0]
arrays = {name: read(i) for name, i in source["attributes"].items()}
points, faces = arrays["POSITION"], read(source["indices"]).reshape(-1, 3)

# Loose pieces: vertices split by the exporter count as joined when they share a position.
_, weld = np.unique(np.round(points, 4), axis=0, return_inverse=True)
weld = weld.ravel()
piece = np.arange(weld.max() + 1)
joined = weld[faces]
while True:
    low = piece[joined].min(1)
    before = piece.copy()
    for corner in range(3):
        np.minimum.at(piece, joined[:, corner], low)
    if np.array_equal(before, piece):
        break
owner = piece[joined[:, 0]]

rows = {}
for p in np.unique(owner):
    used = points[np.unique(faces[owner == p])]
    centre = (used.min(0) + used.max(0)) / 2
    for place, (out, height) in HUBS.items():
        for side, sign in (("left", -1), ("right", 1)):
            reach = np.hypot(used[:, 0] - sign * out, used[:, 1] - height)
            if 4.4 < centre[2] < 5.6 and 1.8 < reach.max() < RADIUS and np.ptp(used[:, 2]) < .25:
                rows.setdefault((place, side), []).append((centre[2], p))

moved = np.zeros(len(faces), bool)
for (place, side), blades in sorted(rows.items()):
    blades.sort()
    if len(blades) != 2 * BLADES_PER_ROW:
        raise SystemExit(f"{side} {place}: expected {2 * BLADES_PER_ROW} blades, found {len(blades)}")
    for row, group in (("rear", blades[:BLADES_PER_ROW]), ("front", blades[BLADES_PER_ROW:])):
        mine = np.isin(owner, [p for _, p in group])
        moved |= mine
        used, index = np.unique(faces[mine], return_inverse=True)
        out, height = HUBS[place]
        hub = np.array([(-1 if side == "left" else 1) * out, height, np.mean([z for z, _ in group])])
        attributes = {name: add(source["attributes"][name], (data[used] - hub).astype("<f4") if name == "POSITION" else data[used])
                      for name, data in arrays.items()}
        name = f"prop_{row}_{side}_{place}"
        gltf["meshes"].append({"name": name, "primitives": [{**source, "attributes": attributes,
                                                              "indices": add(source["indices"], index.astype("<u2").reshape(-1, 1))}]})
        gltf["nodes"].append({"name": name, "mesh": len(gltf["meshes"]) - 1, "translation": hub.tolist()})
        gltf["scenes"][0]["nodes"].append(len(gltf["nodes"]) - 1)
if len(rows) != 4:
    raise SystemExit("Expected four engines")

used, index = np.unique(faces[~moved], return_inverse=True)
for name, data in arrays.items():
    fill(gltf["accessors"][source["attributes"][name]], data[used])
fill(gltf["accessors"][source["indices"]], index.astype("<u2").reshape(-1, 1))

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
print(f"{int(moved.sum())} triangles in {len(gltf['nodes']) - 1} propeller rows, {len(faces) - int(moved.sum())} left in the body")
