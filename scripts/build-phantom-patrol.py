"""Build the sortie-capable Phantom from the aligned source GLB.

Python 3 and NumPy. The source has no landing gear and is about 17.5% oversize.
This rescales it to the published span, removes the bomb clusters, moves the
origin to the ground under the main wheels and adds three retractable gear legs.
The legs are simple original geometry. See public/models/CREDITS.md.
Coordinates are glTF, nose +Z, metres.
"""
import json
from pathlib import Path
import struct

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/phantom-andertan-aligned.glb"
OUTPUT = ROOT / "public/models/phantom-patrol.glb"
SPAN = 11.77       # Published F-4 span.
STANCE = 0.20      # Lifts the fin tip to the published 5.0 m height.
MAIN_Z, NOSE_Z, TRACK = -2.0, 5.05, 5.45  # Relative to mid-length. Wheelbase about 7.1 m.

src = SOURCE.read_bytes()
size, = struct.unpack_from("<I", src, 12)
doc = json.loads(src[20:20 + size])
blob = bytearray(src[28 + size:])
TYPES = {5126: "<f4", 5125: "<u4", 5123: "<u2"}


def locate(index):
    a = doc["accessors"][index]
    v = doc["bufferViews"][a["bufferView"]]
    return a, v.get("byteOffset", 0) + a.get("byteOffset", 0), v.get("byteStride")


def read(index, width):
    a, start, stride = locate(index)
    kind = np.dtype(TYPES[a["componentType"]])
    step = stride or width * kind.itemsize
    rows = np.ndarray((a["count"], width), kind, blob, start, (step, kind.itemsize))
    return rows.copy()


def matrix(node):
    return np.array(node.get("matrix", np.eye(4).T.flatten()), dtype=float).reshape(4, 4).T


def world(target):
    def walk(index, parent):
        m = parent @ matrix(doc["nodes"][index])
        if doc["nodes"][index].get("mesh") == target:
            return m
        for child in doc["nodes"][index].get("children", []):
            found = walk(child, m)
            if found is not None:
                return found
    return walk(doc["scenes"][0]["nodes"][0], np.eye(4))


def islands(points, tris):
    """Label triangles by connected component after welding split vertices."""
    _, weld = np.unique(np.round(points, 3), axis=0, return_inverse=True)
    t = weld.reshape(-1)[tris]
    label = np.arange(t.max() + 1)
    while True:
        low = label[t].min(axis=1)
        new = label.copy()
        for c in range(3):
            np.minimum.at(new, t[:, c], low)
        new = new[new]
        if (new == label).all():
            return label[t[:, 0]]
        label = new


placed = []
removed = 0
for m, mesh in enumerate(doc["meshes"]):
    prim = mesh["primitives"][0]
    local = read(prim["attributes"]["POSITION"], 3)
    pose = world(m)
    if pose is None:  # The engine plume node is detached in the source.
        continue
    xyz = local @ pose[:3, :3].T + pose[:3, 3]
    tris = read(prim["indices"], 1).reshape(-1, 3).astype(int)
    labels = islands(local, tris)
    keep = np.ones(len(tris), bool)
    for label in np.unique(labels):
        use = labels == label
        p = xyz[np.unique(tris[use])]
        # Bomb clusters and their racks hang wholly below the Sidewinder rails.
        if p[:, 1].max() < 0.98 and 1.9 < abs(p[:, 0]).min() and abs(p[:, 0]).max() < 3.05:
            keep[use] = False
    removed += int((~keep).sum())
    tris = tris[keep]
    a, start, _ = locate(prim["indices"])
    data = tris.astype(TYPES[a["componentType"]]).tobytes()
    blob[start:start + len(data)] = data
    a["count"] = tris.size
    a.pop("min", None), a.pop("max", None)
    placed.append(xyz[tris.flatten()])
verts = np.concatenate(placed)
scale = SPAN / np.ptp(verts[:, 0])
middle = (verts[:, 2].max() + verts[:, 2].min()) / 2
root = doc["nodes"][doc["scenes"][0]["nodes"][0]]
fit = np.diag([scale, scale, scale, 1.0])
fit[:3, 3] = [0, STANCE, -middle * scale - MAIN_Z]
root["matrix"] = (fit @ matrix(root)).T.flatten().tolist()
root["name"] = "airframe"


def view(data):
    blob.extend(bytes(-len(blob) % 4))
    doc["bufferViews"].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data)))
    blob.extend(data)
    return len(doc["bufferViews"]) - 1


def accessor(a, kind, component):
    item = dict(bufferView=view(a.tobytes()), count=len(a), type=kind, componentType=component)
    if kind == "VEC3":
        item.update(min=a.min(0).tolist(), max=a.max(0).tolist())
    doc["accessors"].append(item)
    return len(doc["accessors"]) - 1


paints = {}
for name, colour, metal, rough in (("gear-white", [.62, .64, .64, 1], .1, .5),
                                   ("gear-steel", [.42, .44, .46, 1], .7, .35),
                                   ("gear-tyre", [.025, .025, .027, 1], 0, .85)):
    paints[name] = len(doc["materials"])
    doc["materials"].append(dict(name=name, doubleSided=True, pbrMetallicRoughness=dict(
        baseColorFactor=colour, metallicFactor=metal, roughnessFactor=rough)))


def tube(a, b, radius, sides=16, bevel=0.0):
    """Closed cylinder from a to b, with an optional rounded shoulder for tyres."""
    a, b = np.array(a, float), np.array(b, float)
    axis = (b - a) / np.linalg.norm(b - a)
    u = np.cross(axis, [0, 0, 1] if abs(axis[2]) < .9 else [1, 0, 0])
    u /= np.linalg.norm(u)
    v = np.cross(axis, u)
    ring = [np.cos(t) * u + np.sin(t) * v for t in np.linspace(0, 2 * np.pi, sides, endpoint=False)]
    rows = [(a, radius - bevel), (a + axis * bevel, radius), (b - axis * bevel, radius), (b, radius - bevel)] if bevel else [(a, radius), (b, radius)]
    faces = []
    for i in range(sides):
        j = (i + 1) % sides
        for (p, r), (q, s) in zip(rows, rows[1:]):
            faces += [[p + r * ring[i], p + r * ring[j], q + s * ring[j]], [p + r * ring[i], q + s * ring[j], q + s * ring[i]]]
        for centre, r, turn in ((rows[0][0], rows[0][1], -1), (rows[-1][0], rows[-1][1], 1)):
            faces.append([centre, centre + r * ring[i], centre + r * ring[j]][::turn])
    return np.array(faces)


def plate(centre, half):
    c, h = np.array(centre, float), np.array(half, float)
    faces = []
    for k in range(3):
        for s in (-1, 1):
            n, p, q = np.eye(3)[k] * h * s, np.eye(3)[(k + 1) % 3] * h, np.eye(3)[(k + 2) % 3] * h
            quad = [c + n - p - q, c + n + p - q, c + n + p + q, c + n - p + q][::s]
            faces += [[quad[0], quad[1], quad[2]], [quad[0], quad[2], quad[3]]]
    return np.array(faces)


def leg(name, pivot, parts):
    primitives = []
    for paint, shapes in parts.items():
        tris = np.concatenate(shapes)
        n = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        primitives.append(dict(material=paints[paint], attributes=dict(
            POSITION=accessor(tris.reshape(-1, 3).astype("<f4"), "VEC3", 5126),
            NORMAL=accessor(np.repeat(n, 3, axis=0).astype("<f4"), "VEC3", 5126))))
    doc["scenes"][0]["nodes"].append(len(doc["nodes"]))
    doc["nodes"].append(dict(name=name, mesh=len(doc["meshes"]), translation=pivot))
    doc["meshes"].append(dict(name=name, primitives=primitives))


# Main legs: single 0.76 m wheels outboard-doored, folding inward about the wing hinge.
HINGE = 1.52
for name, side in (("gear_left", 1), ("gear_right", -1)):
    r, down = 0.38, 0.38 - HINGE
    leg(name, [side * TRACK / 2, HINGE, 0], {
        "gear-white": [tube([0, .1, 0], [0, down + .42, 0], .085), plate([side * .2, -.42, 0], [.018, .5, .36]),
                       tube([-side * .75, .02, 0], [0, down + .5, 0], .04, 10),
                       tube([-.16, down, 0], [.16, down, 0], .19, 20)],
        "gear-steel": [tube([0, down + .45, 0], [0, down, 0], .055), tube([0, down + .4, -.09], [0, down + .02, -.13], .03, 8)],
        "gear-tyre": [tube([-.14, down, 0], [.14, down, 0], r, 28, .045)],
    })
# Twin nose wheels, folding aft.
HINGE, r = 1.55, 0.23
down = r - HINGE
leg("gear_nose", [0, HINGE, NOSE_Z - MAIN_Z], {
    "gear-white": [tube([0, .1, 0], [0, down + .5, 0], .075), plate([0, -.38, .16], [.24, .42, .016]),
                   tube([0, .02, -.7], [0, down + .55, 0], .035, 10)],
    "gear-steel": [tube([0, down + .5, 0], [0, down, 0], .05), tube([-.24, down, 0], [.24, down, 0], .05, 12)],
    "gear-tyre": [tube([s * .1, down, 0], [s * .24, down, 0], r, 24, .03) for s in (-1, 1)],
})

extras = doc["asset"].setdefault("extras", {})
extras["modifications"] = (extras.get("modifications", "") + " Then for phantom-patrol.glb: scaled to 11.77 m span, "
                           "bomb clusters removed, origin moved to the ground under the main wheels, original simple landing gear added.")
blob.extend(bytes(-len(blob) % 4))
doc["buffers"] = [dict(byteLength=len(blob))]
header = json.dumps(doc, separators=(",", ":"), allow_nan=False).encode()
header += b" " * (-len(header) % 4)
OUTPUT.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(blob), len(header), b"JSON") + header
                   + struct.pack("<I4s", len(blob), b"BIN\0") + blob)
size = (verts.max(0) - verts.min(0)) * scale
print(f"scale {scale:.4f}, {size[0]:.2f} m span, {size[2]:.2f} m long, fin {verts[:, 1].max() * scale + STANCE:.2f} m, "
      f"lowest store {verts[:, 1].min() * scale + STANCE:.2f} m, {removed} bomb triangles removed")
