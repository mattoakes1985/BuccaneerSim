#!/usr/bin/env python3
"""Convert the FlightGear Buccaneer S.2B cockpit (GPL-2.0) to one GLB plus a JSON of moving parts.
Usage: python3 -I scripts/build-cockpit.py <checkout of FGMEMBERS/Blackburn-Buccaneer> out.glb   (also writes out.json)
Model frame: x aft, y right, z up. Output (glTF): x right, y up, z aft."""
import io, json, math, struct, sys, shlex
import xml.etree.ElementTree as ET
from pathlib import Path
from PIL import Image

ROOT = Path(sys.argv[1]).resolve()
PREFIX = "Aircraft/Blackburn-Buccaneer/"
missing, nodes, textures = [], [], {}

def resolve(base, name):
    name = name.strip()
    p = ROOT / name[len(PREFIX):] if name.startswith(PREFIX) else base / name
    if not p.exists() and p.parent.is_dir():
        p = next((q for q in p.parent.iterdir() if q.name.lower() == p.name.lower()), p)
    p = p.resolve()
    if ROOT not in p.parents or not p.is_file():
        missing.append(name); return None
    return p

def mul(a, b): return [[sum(a[i][k]*b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]
def trans(x, y, z): return [[1,0,0,x],[0,1,0,y],[0,0,1,z],[0,0,0,1]]
def rot(axis, deg):
    x, y, z = axis; n = math.sqrt(x*x+y*y+z*z) or 1; x, y, z = x/n, y/n, z/n
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg)); t = 1-c
    return [[t*x*x+c, t*x*y-s*z, t*x*z+s*y, 0],[t*x*y+s*z, t*y*y+c, t*y*z-s*x, 0],
            [t*x*z-s*y, t*y*z+s*x, t*z*z+c, 0],[0,0,0,1]]
IDENT = trans(0,0,0)
def apply(m, p): return tuple(m[i][0]*p[0]+m[i][1]*p[1]+m[i][2]*p[2]+m[i][3] for i in range(3))
def num(e, tag, d=0.0):
    t = e.findtext(tag) if e is not None else None
    return float(t) if t and t.strip() else d

def read_ac(path):
    lines = iter(path.read_text(errors="replace").splitlines())
    assert next(lines).startswith("AC3D")
    mats, roots = [], []
    def obj():
        o = dict(name="", tex=None, rep=(1,1), loc=(0,0,0), rot=None, v=[], s=[], kids=[], crease=45.0)
        for line in lines:
            k, _, rest = line.strip().partition(" ")
            if k == "name": o["name"] = rest.strip('"')
            elif k == "data": next(lines)
            elif k == "texture": o["tex"] = shlex.split(rest)[0]
            elif k == "texrep": o["rep"] = tuple(map(float, rest.split()))
            elif k == "loc": o["loc"] = tuple(map(float, rest.split()))
            elif k == "rot": o["rot"] = list(map(float, rest.split()))
            elif k == "crease": o["crease"] = float(rest)
            elif k == "numvert": o["v"] = [tuple(map(float, next(lines).split()[:3])) for _ in range(int(rest))]
            elif k == "SURF":
                flags = int(rest, 16); mat = 0; refs = []
                for l2 in lines:
                    a = l2.split()
                    if a[0] == "mat": mat = int(a[1])
                    elif a[0] == "refs":
                        for _ in range(int(a[1])):
                            r = next(lines).split(); refs.append((int(r[0]), float(r[1]), float(r[2])))
                        break
                if flags & 0xF == 0 and len(refs) >= 3: o["s"].append((flags, mat, refs))
            elif k == "kids":
                for _ in range(int(rest)):
                    head = next(lines)
                    while not head.startswith("OBJECT"): head = next(lines)
                    o["kids"].append(obj())
                return o
        return o
    for line in lines:
        if line.startswith("MATERIAL"):
            a = shlex.split(line)
            rgb = tuple(float(v) for v in a[a.index("rgb")+1:a.index("rgb")+4])
            mats.append((rgb, float(a[a.index("trans")+1])))
        elif line.startswith("OBJECT"): roots.append(obj())
    return mats, roots

def emit(path, matrix, hidden, only=None):
    mats, roots = read_ac(path)
    def walk(o, parent, above=()):
        above = above + (o["name"],)
        local = trans(*o["loc"])
        if o["rot"]:
            r = o["rot"]
            local = mul(local, [[r[0],r[3],r[6],0],[r[1],r[4],r[7],0],[r[2],r[5],r[8],0],[0,0,0,1]])
        here = mul(parent, local)
        if o["s"] and o["name"] not in hidden and (only is None or o["name"] in only):
            pts = []
            for v in o["v"]:
                a = apply(here, v)                       # AC3D frame
                m = apply(matrix, (a[0], -a[2], a[1]))   # model frame
                pts.append((m[1], m[2], m[0]))           # glTF frame
            tex = resolve(path.parent, o["tex"]) if o["tex"] else None
            groups = {}
            def face_normal(ids):
                n = [0,0,0]
                for i in range(len(ids)):
                    a, b = pts[ids[i]], pts[ids[(i+1) % len(ids)]]
                    n[0] += (a[1]-b[1])*(a[2]+b[2]); n[1] += (a[2]-b[2])*(a[0]+b[0]); n[2] += (a[0]-b[0])*(a[1]+b[1])
                l = math.sqrt(sum(c*c for c in n)) or 1
                return tuple(c/l for c in n)
            faces = [(f, m, refs, face_normal([r[0] for r in refs])) for f, m, refs in o["s"]]
            around = {}
            for f, m, refs, n in faces:
                for r in refs: around.setdefault(r[0], []).append(n)
            limit = math.cos(math.radians(60.0 if o["name"] in SMOOTH else o["crease"]))
            for f, m, refs, n in faces:
                rgb, alpha = mats[m] if m < len(mats) else ((0.6,0.6,0.6), 0)
                g = groups.setdefault((tex, rgb, alpha), ([], [], []))
                def corner(r):
                    nn = n
                    if f & 0x10 or o["name"] in SMOOTH:
                        near = [q for q in around[r[0]] if sum(x*y for x,y in zip(q,n)) >= limit]
                        s = [sum(c) for c in zip(*near)] or list(n)
                        l = math.sqrt(sum(c*c for c in s)) or 1
                        nn = tuple(c/l for c in s)
                    return pts[r[0]], nn, (r[1]*o["rep"][0], 1 - r[2]*o["rep"][1])
                for i in range(1, len(refs)-1):
                    for r in (refs[0], refs[i], refs[i+1]):
                        p, nn, uv = corner(r)
                        g[0].append(p); g[1].append(nn); g[2].append(uv)
            nodes.append((o["name"] or path.stem, path.stem, groups, above))
        for k in o["kids"]: walk(k, here, above)
    for r in roots: walk(r, IDENT)

# The HUD canvas is a FlightGear-drawn surface and would show as a white slab.
HIDDEN = {"HUD-canvas", "hud-glass"}  # the game draws its own sight glass
# Curved parts the original shades flat, which shows every facet.
SMOOTH = {"canopy-frame", "cylinder", "disk"}
# The E2B standby compass assembly sits across the forward view; left out.
SKIP_FILES = {"e2b.xml"}
GLASS_ALPHA = 0.07
GLASS = ("canopy-glass", "front-glass", "hud-glass", "shield")

animations = []

def collect(path, root, matrix):
    def point(e, tags):
        return [num(e, t) for t in tags]
    def glb(v): return [round(v[1], 6), round(v[2], 6), round(v[0], 6)]
    for a in root.findall("animation"):
        kind = a.findtext("type")
        names = [e.text.strip() for e in a.findall("object-name")]
        axis = a.find("axis")
        if kind not in ("rotate", "translate") or not names or axis is None: continue
        c = point(a.find("center"), ("x-m", "y-m", "z-m"))
        if axis.find("x1-m") is not None:
            p1 = point(axis, ("x1-m", "y1-m", "z1-m")); p2 = point(axis, ("x2-m", "y2-m", "z2-m"))
            c = [(i+j)/2 for i, j in zip(p1, p2)]; d = [j-i for i, j in zip(p1, p2)]
        else:
            d = point(axis, ("x", "y", "z"))
        centre = apply(matrix, c)
        direction = [i-j for i, j in zip(apply(matrix, d), apply(matrix, (0, 0, 0)))]
        scale = math.sqrt(sum(v*v for v in apply(matrix, (1, 0, 0)) ) ) and math.sqrt(sum((matrix[i][0])**2 for i in range(3)))
        n = math.sqrt(sum(v*v for v in direction)) or 1
        animations.append({"kind": kind, "parts": [f"{path.stem}/{x}" for x in names],
                           "property": (a.findtext("property") or "").strip(), "centre": glb(centre),
                           "axis": glb([v/n for v in direction]), "scale": round(scale, 4)})

def load(path, matrix, depth=0):
    if depth > 6 or path.name in SKIP_FILES: return
    if path.suffix.lower() == ".ac":
        emit(path, matrix, HIDDEN); return
    root = ET.parse(path).getroot()
    hidden = set(HIDDEN)
    for a in root.findall("animation"):
        if a.findtext("type") == "select":
            hidden.update(e.text for e in a.findall("object-name"))
    own = root.findtext("path")
    if own and own.strip():
        p = resolve(path.parent, own)
        if p:
            before = len(nodes); emit(p, matrix, hidden)
            # Parts are named after the XML that animates them.
            nodes[before:] = [(n, path.stem, g, a) for n, _, g, a in nodes[before:]]
    collect(path, root, matrix)
    for m in root.findall("model"):
        sub = m.findtext("path")
        if not sub: continue
        p = resolve(path.parent, sub)
        if not p: continue
        o = m.find("offsets")
        t = mul(matrix, trans(num(o,"x-m"), num(o,"y-m"), num(o,"z-m")))
        t = mul(mul(mul(t, rot((0,0,1), num(o,"heading-deg"))), rot((0,1,0), num(o,"pitch-deg"))), rot((1,0,0), num(o,"roll-deg")))
        for a in m.findall("overlay/animation"):
            if a.findtext("type") == "scale":
                s = [num(a, k+"-offset", 1.0) for k in "xyz"]
                t = mul(t, [[s[0],0,0,0],[0,s[1],0,0],[0,0,s[2],0],[0,0,0,1]])
        load(p, t, depth+1)

def merge_static():
    """Join everything that never moves into one node, so it costs one draw call per material."""
    moving = {x for a in animations for part in a["parts"] for x in [part]}
    keep, static = [], {}
    for index, (name, source, groups, above) in enumerate(nodes):
        full = f"{source}/{name}#{index}"
        if full in moving or (source, name) in {("attitude_rb", "face"), ("speed_display", "scale_background")} \
                or (source == "speed_display" and "scale_background" in above):
            keep.append((full, groups))
        else:
            for key, g in groups.items():
                target = static.setdefault(key + (name.lower() in GLASS,), ([], [], []))
                for mine, theirs in zip(target, g): mine.extend(theirs)
    glass = {k[:3]: v for k, v in static.items() if k[3]}
    solid = {k[:3]: v for k, v in static.items() if not k[3]}
    return keep + [("static/solid", solid), ("static/glass", glass)]

def write(out):
    blob = bytearray(); views=[]; accessors=[]; images=[]; texs=[]; materials=[]; matkey={}; meshes=[]; gnodes=[]
    def view(data):
        while len(blob) % 4: blob.append(0)
        views.append({"buffer":0,"byteOffset":len(blob),"byteLength":len(data)}); blob.extend(data); return len(views)-1
    def accessor(rows, kind):
        flat = [c for r in rows for c in r]
        a = {"bufferView":view(struct.pack("<%df"%len(flat), *flat)),"componentType":5126,"count":len(rows),"type":kind}
        if kind == "VEC3":
            a["min"] = [min(r[i] for r in rows) for i in range(3)]; a["max"] = [max(r[i] for r in rows) for i in range(3)]
        accessors.append(a); return len(accessors)-1
    def texture(p):
        if p not in textures:
            im = Image.open(p); im.load(); im = im.convert("RGBA")
            if max(im.size) > 2048: im.thumbnail((2048,2048))
            b = io.BytesIO(); clear = im.getextrema()[3][0] < 250
            im.save(b, "PNG", optimize=True)
            images.append({"bufferView":view(b.getvalue()),"mimeType":"image/png"})
            texs.append({"source":len(images)-1,"sampler":0}); textures[p] = (len(texs)-1, clear)
        return textures[p]
    for name, groups in merge_static():
        prims = []
        for (tex, rgb, alpha), (pos, nor, uv) in groups.items():
            name_is_glass = name == "static/glass" or name.split("/")[-1].split("#")[0].lower() in GLASS
            key = (tex, rgb, alpha, name_is_glass)
            if key not in matkey:
                colour = [1,1,1] if tex else [c ** 2.2 for c in rgb]
                m = {"pbrMetallicRoughness":{"baseColorFactor":colour+[1-alpha],"metallicFactor":0,"roughnessFactor":0.75},"doubleSided":True}
                if tex:
                    i, clear = texture(tex)
                    m["pbrMetallicRoughness"]["baseColorTexture"] = {"index":i}
                    if clear: m["alphaMode"] = "MASK"
                if alpha > 0.01: m["alphaMode"] = "BLEND"
                if name_is_glass:
                    m["pbrMetallicRoughness"].update(baseColorFactor=[0.55,0.68,0.7,GLASS_ALPHA], roughnessFactor=0.1); m.pop("baseColorTexture", None)
                    m["pbrMetallicRoughness"].pop("baseColorTexture", None); m["alphaMode"] = "BLEND"
                materials.append(m); matkey[key] = len(materials)-1
            prims.append({"attributes":{"POSITION":accessor(pos,"VEC3"),"NORMAL":accessor(nor,"VEC3"),"TEXCOORD_0":accessor(uv,"VEC2")},"material":matkey[key]})
        meshes.append({"primitives":prims}); gnodes.append({"name":name,"mesh":len(meshes)-1})
    doc = {"asset":{"version":"2.0","copyright":"FlightGear Blackburn Buccaneer S.2B, Vivian Meazza et al, GPL-2.0"},
           "scene":0,"scenes":[{"nodes":list(range(len(gnodes)))}],"nodes":gnodes,"meshes":meshes,"materials":materials,
           "accessors":accessors,"bufferViews":views,"buffers":[{"byteLength":len(blob)}]}
    if images: doc.update(images=images, textures=texs, samplers=[{}])
    js = json.dumps(doc).encode(); js += b" " * (-len(js) % 4); blob.extend(b"\0" * (-len(blob) % 4))
    with open(out,"wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(blob)))
        f.write(struct.pack("<I4s", len(js), b"JSON")+js)
        f.write(struct.pack("<I4s", len(blob), b"BIN\0")+blob)

# Buccaneer-S2B.xml places interior.xml here.
load(ROOT/"Models/interior.xml", trans(-9.16, 0.0, 0.02))
# The original has the control column commented out of interior.xml; it is placed as written there.
load(ROOT/"Instruments/stick.xml", mul(trans(-9.16, 0.0, 0.02), trans(-0.05, 0.0, -0.05)))
# Canopy bow, canopy glass and windscreen come from the exterior model.
emit(ROOT/"Models/buccaneers2.ac", IDENT, set(),
     {"canopy-frame", "canopy-glass", "front-glass", "wires", "BD_LOD_100_mat29",
      "AD_LOD_100_mat03", "AE_LOD_100_mat04", "AZ_LOD_100_mat25", "BC_LOD_100_mat28", "forward-fuselage"})
# The windscreen arch of the bow is rebuilt smooth by the game (the original is a dozen flat facets).
for name, source, groups, above in nodes:
    if name == "canopy-frame":
        for key, (pos, nor, uv) in list(groups.items()):
            keep = [i for i in range(0, len(pos), 3) if max(p[2] for p in pos[i:i + 3]) > -5.4]
            groups[key] = ([v for i in keep for v in pos[i:i + 3]], [v for i in keep for v in nor[i:i + 3]], [v for i in keep for v in uv[i:i + 3]])
# The nose ahead of the windscreen and the refuelling probe, so they show when the pilot's head rises.
NOSE = {"AD_LOD_100_mat03", "AE_LOD_100_mat04", "AZ_LOD_100_mat25", "BC_LOD_100_mat28", "forward-fuselage"}
for name, source, groups, above in nodes:
    if name in NOSE and source == "buccaneers2":
        for key, (pos, nor, uv) in list(groups.items()):
            keep = [i for i in range(0, len(pos), 3) if max(p[2] for p in pos[i:i + 3]) < -6.2]
            groups[key] = ([v for i in keep for v in pos[i:i + 3]], [v for i in keep for v in nor[i:i + 3]], [v for i in keep for v in uv[i:i + 3]])
# The sight's black housing is rebuilt in the game as a better-shaped box, so drop the model's octagonal one.
def in_housing(p):
    return -0.1 <= p[0] <= 0.04 and 0.915 <= p[1] <= 1.01 and -5.89 <= p[2] <= -5.74
for name, source, groups, above in nodes:
    for key, (pos, nor, uv) in list(groups.items()):
        keep = [i for i in range(0, len(pos), 3) if not all(in_housing(p) for p in pos[i:i + 3])]
        if not keep:
            del groups[key]
        elif len(keep) * 3 != len(pos):
            groups[key] = ([v for i in keep for v in pos[i:i + 3]], [v for i in keep for v in nor[i:i + 3]], [v for i in keep for v in uv[i:i + 3]])
# The flat photographic panel plate (bucpanel.jpg): the game builds the panel as real geometry instead.
import os
for name, source, groups, above in nodes:
    for key, (pos, nor, uv) in list(groups.items()):
        if not key[0] or os.path.basename(str(key[0])) != "bucpanel.jpg":
            continue
        keep = [i for i in range(0, len(pos), 3) if not all(-5.86 <= p[2] <= -5.78 and -0.5 <= p[0] <= 0.42 and 0.45 <= p[1] <= 1.06 for p in pos[i:i + 3])]
        if not keep:
            del groups[key]
        else:
            groups[key] = ([v for i in keep for v in pos[i:i + 3]], [v for i in keep for v in nor[i:i + 3]], [v for i in keep for v in uv[i:i + 3]])
# The airspeed indicator and the standby heading indicator now stand on top of the shroud, rebuilt in the game.
def in_old_dials(p):
    return -5.9 <= p[2] <= -5.75 and (-0.27 <= p[0] <= -0.168 and 0.84 <= p[1] <= 0.95 or 0.175 <= p[0] <= 0.245 and 0.885 <= p[1] <= 0.955)
for name, source, groups, above in nodes:
    for key, (pos, nor, uv) in list(groups.items()):
        keep = [i for i in range(0, len(pos), 3) if not all(in_old_dials(p) for p in pos[i:i + 3])]
        if not keep:
            del groups[key]
        elif len(keep) * 3 != len(pos):
            groups[key] = ([v for i in keep for v in pos[i:i + 3]], [v for i in keep for v in nor[i:i + 3]], [v for i in keep for v in uv[i:i + 3]])
# The autopilot panel sits on the arc in the model; in the aircraft it is part of the dashboard face, under the coaming.
# Barrel the panel hangs under (same numbers as src/shroud.ts). The panel lies along the inside of the arch.
BARREL_C, BARREL_R = (-0.03, 0.35), 0.65
PANEL_AT, PANEL_TURN, PANEL_RADIUS = (0.33, 0.875), 0.0, math.hypot(0.33 + 0.03, 0.875 - 0.35)
_o = (PANEL_AT[0] - BARREL_C[0], PANEL_AT[1] - BARREL_C[1])
_len = math.hypot(*_o)
_target = (BARREL_C[0] + _o[0] / _len * PANEL_RADIUS, BARREL_C[1] + _o[1] / _len * PANEL_RADIUS)
def move_panel(p):
    dx, dy = p[0] - PANEL_AT[0], p[1] - PANEL_AT[1]
    c, s_ = math.cos(PANEL_TURN), math.sin(PANEL_TURN)
    return (_target[0] + dx * c - dy * s_, _target[1] + dx * s_ + dy * c, p[2])
def turn_axis(a):
    c, s_ = math.cos(PANEL_TURN), math.sin(PANEL_TURN)
    return [a[0] * c - a[1] * s_, a[0] * s_ + a[1] * c, a[2]]
def in_panel_box(p):
    return 0.19 <= p[0] <= 0.42 and 0.80 <= p[1] <= 0.97 and -5.82 <= p[2] <= -5.74
for name, source, groups, above in nodes:
    for key, (pos, nor, uv) in list(groups.items()):
        if name.startswith("stbd_coaming_panel") or (pos and all(in_panel_box(pos[i]) for i in range(len(pos)))):
            groups[key] = ([move_panel(p) for p in pos], nor, uv)
for a in animations:
    if any(part.startswith("stbd_coaming_panel/") for part in a["parts"]):
        a["centre"] = list(move_panel(a["centre"]))
        a["axis"] = turn_axis(a["axis"])
# The model carries a static copy of the control column as well as the animated one: keep only the animated one.
def in_static_stick(p):
    return -0.06 <= p[0] <= 0.0 and 0.43 <= p[1] <= 0.64 and -5.73 <= p[2] <= -5.63
for name, source, groups, above in nodes:
    if source == "stick":
        continue
    for key, (pos, nor, uv) in list(groups.items()):
        keep = [i for i in range(0, len(pos), 3) if not all(in_static_stick(p) for p in pos[i:i + 3])]
        if not keep:
            del groups[key]
        elif len(keep) * 3 != len(pos):
            groups[key] = ([v for i in keep for v in pos[i:i + 3]], [v for i in keep for v in nor[i:i + 3]], [v for i in keep for v in uv[i:i + 3]])
nodes[:] = [n for n in nodes if n[2]]  # meshes emptied by the filters above
# An animated name may be a group in the AC file: resolve it to the meshes beneath it.
for a in animations:
    found = []
    for part in a["parts"]:
        source, name = part.split("/", 1)
        found += [f"{source}/{n}#{i}" for i, (n, src, _, above) in enumerate(nodes) if src == source and name in above]
    a["parts"] = found
write(sys.argv[2])
Path(sys.argv[2]).with_suffix(".json").write_text(json.dumps([a for a in animations if a["parts"]]))
