"""Build the static, folded deck models from the two checked-in GLBs.

Python 3, NumPy and Pillow. See public/models/CREDITS.md for source licences.
Coordinates stay in glTF space, with +Z towards the nose and origin on deck.
"""
from collections import defaultdict
from io import BytesIO
import json
from pathlib import Path
import struct

import numpy as np
from PIL import Image

MODELS = Path(__file__).resolve().parents[1] / "public/models"


# Deck-relative hinge fitted to this mesh. See docs/carrier.md for references.
HINGE_X = 2.72
HINGE_Y = 2.46


def fold_wings(faces):
    """Split the skin at the inboard hinge before turning each outer panel."""
    result = []
    for side in (-1, 1):
        distance = side * faces[:, :, 0] - HINGE_X
        keep = distance.max(axis=1) <= 1e-5
        outside = distance.min(axis=1) >= -1e-5
        moving = list(faces[outside & ~keep])
        fixed = list(faces[keep])
        seams = []
        for tri, ds in zip(faces[~(keep | outside)], distance[~(keep | outside)]):
            halves = [[], []]
            for i, d in enumerate(ds):
                if (d > 0) != (ds[i-1] > 0):
                    point = tri[i] + (tri[i-1] - tri[i]) * d / (d - ds[i-1])
                    for half in halves:
                        half.append(point)
                halves[int(d > 0)].append(tri[i])
            # The shared cut runs in opposite directions on the two halves.
            fixed_edge = [v for v in halves[0] if abs(side * v[0] - HINGE_X) < 1e-5]
            if len(fixed_edge) == 2:
                a, b = fixed_edge
                if halves[0][0] is a and halves[0][-1] is b:
                    a, b = b, a
                seams.append([a, b])
            for target, polygon in zip((fixed, moving), halves):
                target.extend([polygon[0], polygon[k-1], polygon[k]] for k in range(2, len(polygon)))
        faces = np.asarray(fixed).reshape(-1, 3, faces.shape[-1])
        if moving:
            panel = np.asarray(moving)
            angle = side * np.radians(120)
            c, s = np.cos(angle), np.sin(angle)
            pivot = [side * HINGE_X, HINGE_Y]
            rot = [[c, s], [-s, c]]
            panel[:, :, :2] = (panel[:, :, :2] - pivot) @ rot + pivot
            panel[:, :, 3:5] = panel[:, :, 3:5] @ rot
            result.append(panel)
            if seams:
                # Bridge the exposed skin with a dark metal hinge strip.
                edge = np.array(seams)
                turn = edge.copy()
                turn[:, :, :2] = (edge[:, :, :2] - pivot) @ rot + pivot
                strip = np.concatenate([edge, turn], axis=1)[:, [[1, 0, 2], [1, 2, 3]]].reshape(-1, 3, 11)
                a, b, c = strip[:, :, :3].transpose(1, 0, 2)
                normals = np.cross(b - a, c - a)
                strip[:, :, 3:6] = normals[:, None, :]
                strip[:, :, 6:9] = [.08, .09, .10]
                batches["buccaneer"].append(strip[np.linalg.norm(normals, axis=1) > 1e-9])
    return np.concatenate(result + [faces])


def fold_blades(vertices):
    # Five blade roots at 72 degree intervals. Swing the outer lengths aft,
    # leaving the hub intact and stacking the blades clear of the tail boom.
    x, y, z = vertices[:, :3].T
    radius = np.hypot(x, z)
    angle = np.arctan2(x, z)
    for i in range(-2, 3):
        heading = np.pi + i * np.radians(72)
        use = (radius > .84) & (np.cos(angle - heading) > np.cos(np.pi / 5))
        pivot = .84 * np.array([np.sin(heading), np.cos(heading)])
        turn = np.pi + i * np.radians(5) - heading
        c, s = np.cos(turn), np.sin(turn)
        for start in (0, 3):
            pair = vertices[:, start:start+3:2]
            centre = pivot if start == 0 else 0
            pair[use] = (pair[use] - centre) @ [[c, -s], [s, c]] + centre
        y[use] += (radius[use] - .84) * (.105 + .012 * abs(i))


batches = defaultdict(list)
out = dict(asset=dict(version="2.0", generator="BuccaneerSim deck aircraft",
                      copyright="Buccaneer by manilov.ap CC BY 4.0, Sea King by mgg8 CC0. Folded and repainted."),
           nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[], scene=0)
blob = bytearray()


def view(data):
    blob.extend(bytes(-len(blob) % 4))
    out["bufferViews"].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data)))
    blob.extend(data)
    return len(out["bufferViews"]) - 1


def aircraft(file, jet):
    src = (MODELS / file).read_bytes()
    length, = struct.unpack_from("<I", src, 12)
    doc = json.loads(src[20:20+length])
    data = src[28+length:]

    def raw(index):
        v = doc["bufferViews"][index]
        start = v.get("byteOffset", 0)
        return data[start:start+v["byteLength"]]

    def read(index):
        a = doc["accessors"][index]
        values = np.frombuffer(raw(a["bufferView"]), {5123: "<u2", 5126: "<f4"}[a["componentType"]])
        return (values / 65535 if a.get("normalized") else values).reshape(a["count"], -1)

    def visit(index, offset):
        node = doc["nodes"][index]
        origin = offset + node.get("translation", [0, 0, 0])
        for child in node.get("children", []):
            visit(child, origin)
        if "mesh" not in node:
            return
        for p in doc["meshes"][node["mesh"]]["primitives"]:
            m = p["material"]
            # Closed airbrake interiors, running fan discs and seated crew are hidden.
            if jet and (m in (5, 6, 12, 28) or (m == 27 and node["name"].startswith(("brake", "fixed")))):
                continue
            attrs = p["attributes"]
            xyz, normals, uv = [read(attrs[k]) for k in ("POSITION", "NORMAL", "TEXCOORD_0")]
            mat = doc["materials"][m]["pbrMetallicRoughness"]
            colour = np.full(xyz.shape, mat.get("baseColorFactor", [1, 1, 1])[:3], dtype=float)
            group = "buccaneer" if jet else "sea-king"
            if "baseColorTexture" in mat:
                image = doc["images"][doc["textures"][mat["baseColorTexture"]["index"]]["source"]]
                pixels = raw(image["bufferView"])
                if jet and m == 16:
                    # Preserve the original detailed skin and roundels, including
                    # UVs interpolated across triangles that straddle the fold.
                    group = "buccaneer-skin"
                    if "images" not in out:
                        out["images"] = [dict(bufferView=view(pixels), mimeType=image["mimeType"])]
                        out["textures"] = [dict(source=0)]
                    colour *= [.81, .88, 1.]
                else:
                    palette = np.asarray(Image.open(BytesIO(pixels)).convert("RGB"))
                    col, row = ((uv % 1) * palette.shape[1::-1]).astype(int).T
                    colour = (palette[row, col] / 255.) ** 2.2
            if jet:
                if m == 1:
                    colour[:] = [.046, .109, .145]
                if m == 25:
                    colour *= .09
                if m == 27:
                    colour *= read(attrs["COLOR_0"])[:, :3]
            else:
                if m in (0, 1, 2, 8):
                    colour = (.65 + .35 * colour[:, :1]) * [.086, .148, .214]
                if m == 6:
                    colour[:] = [.025, .062, .082]
                if m == 3 and node["name"] == "main_rotor":
                    colour[np.hypot(xyz[:, 0], xyz[:, 2]) > 8.95] = [.96, .59, .04]
            vertices = np.column_stack([xyz, normals, colour, uv])
            if node["name"] == "main_rotor":
                fold_blades(vertices)
            vertices[:, :3] += origin
            tris = vertices[read(p["indices"]).reshape(-1, 3)]
            if not jet and m == 3 and node["name"] == "body":
                # The rescue legend and RAF lettering are raised triangles
                # on both sides. Remove just these groups on the naval stand-in.
                x, y, z = tris[:, :, :3].transpose(2, 0, 1)
                rescue = (abs(x) > .71) & (y > .87) & (y < 1.18) & (z > 1.46) & (z < 2.88)
                raf = (abs(x) > 1.05) & (y > 1.5) & (y < 1.79) & (z > 1.4) & (z < 2.09)
                tris = tris[~(rescue | raf).all(axis=1)]
            if jet and abs(vertices[:, 0]).max() > HINGE_X:
                tris = fold_wings(tris)
            batches[group].append(tris)

    for root in doc["scenes"][0]["nodes"]:
        visit(root, np.array([0, 2.48 if jet else 0, 0]))


def accessor(a, kind, component):
    obj = dict(bufferView=view(a.tobytes()), count=len(a), type=kind, componentType=component)
    if kind == "VEC3":
        obj.update(min=a.min(0).tolist(), max=a.max(0).tolist())
    if component == 5121:
        obj["normalized"] = True
    out["accessors"].append(obj)
    return len(out["accessors"]) - 1


aircraft("buccaneer-rigged.glb", True)
aircraft("sea-king-har3.glb", False)
for name, pieces in batches.items():
    vertices = np.concatenate(pieces).reshape(-1, 11)
    if name != "buccaneer-skin":
        vertices[:, 9:] = 0
    vertices, indices = np.unique(vertices.astype("<f4"), axis=0, return_inverse=True)
    normals = vertices[:, 3:6]
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    assert np.isfinite(vertices).all()
    rgba = np.column_stack([vertices[:, 6:9], np.ones(len(vertices))])
    attrs = dict(POSITION=accessor(vertices[:, :3], "VEC3", 5126), NORMAL=accessor(normals, "VEC3", 5126),
                 COLOR_0=accessor(np.rint(255 * rgba.clip(0, 1)).astype("u1"), "VEC4", 5121))
    material = dict(metallicFactor=.08, roughnessFactor=.63)
    if name == "buccaneer-skin":
        attrs["TEXCOORD_0"] = accessor(vertices[:, 9:], "VEC2", 5126)
        material["baseColorTexture"] = dict(index=0)
    small = len(vertices) < 65536
    ix = accessor(indices.flatten().astype("<u2" if small else "<u4"), "SCALAR", 5123 if small else 5125)
    prim = dict(attributes=attrs, indices=ix, material=len(out["materials"]))
    out["nodes"].append(dict(name=name, mesh=len(out["meshes"])))
    out["meshes"].append(dict(primitives=[prim]))
    out["materials"].append(dict(name=name, doubleSided=True, pbrMetallicRoughness=material))
    print(name, len(vertices), vertices[:, :3].min(0), vertices[:, :3].max(0))

blob.extend(bytes(-len(blob) % 4))
out.update(buffers=[dict(byteLength=len(blob))], scenes=[dict(nodes=list(range(len(out["nodes"]))))])
header = json.dumps(out, separators=(",", ":"), allow_nan=False).encode()
header += b" " * (-len(header) % 4)
with (MODELS / "deck-aircraft.glb").open("wb") as dest:
    dest.write(struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(blob), len(header), b"JSON"))
    dest.write(header)
    dest.write(struct.pack("<I4s", len(blob), b"BIN\0"))
    dest.write(blob)
