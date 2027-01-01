"""Build the working instrument plates of the Buccaneer navigator's panel: public/cockpit/nav-panel.glb.

Run with Blender 4.5 or later, or Python with the bpy, numpy and Pillow packages:
  blender -b --factory-startup --python-exit-code 1 --python scripts/build-nav-panel.py
  python3 scripts/build-nav-panel.py

Original art for Buccaneer Sim. Two plates, either side of the radar scope in buccaneer-observer.glb, in place of the plain switch boxes
there. Finishes, legends and hardware follow the pilot's panel photographs in .ai-game/references. Which instrument goes where is our own
choice. The frame is the plates' own: metres, x right from the middle of the scope, y up from their foot, z towards the navigator.
src/navCockpit.ts stands them in the cockpit and adds the live dials, counters and flags at the same places.
"""
from math import cos, pi, sin
from pathlib import Path
import os
import random
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/cockpit/nav-panel.glb"
W, H = .74, .335                     # Extent of the artwork, metres, centred on x = 0.
PX = 4096 / W
random.seed(4)
rng = np.random.default_rng(4)

# Dials driven by the game: x, y, radius. Keep in step with src/navCockpit.ts.
LEFT, RIGHT, PLATE = -.255, .255, (.235, .335)
DIALS = [(LEFT - .056, .222, .047), (LEFT + .056, .222, .047), (LEFT - .056, .100, .047), (LEFT + .056, .100, .047), (RIGHT - .056, .222, .047), (RIGHT + .056, .222, .047)]
# The chart board's middle, and how far it lies back. Also in src/navCockpit.ts.
BOARD, BOARD_LEAN = (0, .0425, .352), 1.18
WEAPONS, COUNTERS, FLAGS = (RIGHT, .079), (RIGHT, .306), (LEFT, .306)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 48


# --- Finishes -----------------------------------------------------------------------------------------------------------------------
def finish(name, rgb, roughness, metal=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    return mat


def grain(mat, period, strength, size=128):
    """A small tiling normal map: crackle paint or cast metal."""
    height = np.zeros((size, size))
    for octave in (1, 2, 4):
        n = max(2, int(size / period * octave))
        cells = rng.random((n, n))
        at = np.arange(size) * n / size
        i, f = at.astype(int), at % 1
        f = f * f * (3 - 2 * f)
        a = cells[np.ix_(i % n, i % n)]; b = cells[np.ix_(i % n, (i + 1) % n)]; c = cells[np.ix_((i + 1) % n, i % n)]; d = cells[np.ix_((i + 1) % n, (i + 1) % n)]
        height += ((a * (1 - f) + b * f) * (1 - f[:, None]) + (c * (1 - f) + d * f) * f[:, None]) / octave
    dx, dy = np.roll(height, 1, 1) - np.roll(height, -1, 1), np.roll(height, 1, 0) - np.roll(height, -1, 0)
    n = np.dstack([dx * strength, dy * strength, np.ones_like(dx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    image = bpy.data.images.new(mat.name + "-grain", size, size)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(np.dstack([n * .5 + .5, np.ones((size, size))]).astype("f4").ravel())
    image.pack()
    texture, bump = mat.node_tree.nodes.new("ShaderNodeTexImage"), mat.node_tree.nodes.new("ShaderNodeNormalMap")
    texture.image = image
    mat.node_tree.links.new(texture.outputs["Color"], bump.inputs["Color"])
    mat.node_tree.links.new(bump.outputs["Normal"], mat.node_tree.nodes["Principled BSDF"].inputs["Normal"])


art = finish("nav-art", (1, 1, 1), .62, .05)
crackle = finish("nav-crackle-black", (.022, .024, .025), .58, .1)
bakelite = finish("nav-bakelite", (.016, .016, .017), .34)
rubber = finish("nav-rubber", (.018, .019, .019), .88)
steel = finish("nav-steel", (.40, .39, .36), .36, .85)
dull = finish("nav-dull-steel", (.17, .168, .155), .52, .7)
ivory = finish("nav-ivory", (.62, .59, .49), .45)
red = finish("nav-red", (.42, .025, .018), .42)
yellow = finish("nav-yellow", (.62, .40, .03), .5)
loom = finish("nav-loom", (.045, .04, .032), .8)
amber = finish("nav-lens-amber", (.10, .042, .008), .22)
green = finish("nav-lens-green", (.012, .050, .022), .22)
grain(crackle, 7, 1.5)
grain(rubber, 6, .7)
grain(loom, 5, 1.2)


# --- Shapes: (x, y, z) in the panel's frame ------------------------------------------------------------------------------------------
def add(name, verts, faces, mat, smooth=None, bevel=0, segments=3):
    data = bpy.data.meshes.new(name)
    data.from_pydata([(x, -z, y) for x, y, z in verts], [], faces)
    edit = bmesh.new()
    edit.from_mesh(data)
    bmesh.ops.recalc_face_normals(edit, faces=list(edit.faces))
    edit.to_mesh(data)
    edit.free()
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    for face in data.polygons:
        face.use_smooth = bool(bevel) or bool(smooth)
    if bevel:
        m = obj.modifiers.new("edges", "BEVEL")
        m.width, m.segments, m.limit_method, m.angle_limit = bevel, segments, "ANGLE", .5
        obj.modifiers.new("normals", "WEIGHTED_NORMAL")
    elif smooth:
        obj["smooth"] = smooth
    return obj


def slab(name, outline, back, front, mat, bevel=.0012):
    n = len(outline)
    return add(name, [(x, y, z) for z in (back, front) for x, y in outline],
               [tuple(range(n))[::-1], tuple(range(n, 2 * n)), *[(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]], mat, bevel=bevel)


def rounded(x, y, w, h, r, steps=5):
    return [(x + sx * (w / 2 - r) + r * cos(a), y + sy * (h / 2 - r) + r * sin(a)) for sx, sy, start in ((1, 1, 0), (-1, 1, pi / 2), (-1, -1, pi), (1, -1, 3 * pi / 2))
            for a in (start + pi / 2 * i / steps for i in range(steps + 1))]


def turned(name, x, y, profile, mat, sides=32, flutes=0, depth=0, sharp=.6, closed=True):
    """A lathe along z. `profile` is (radius, z). With flutes, the points between a quarter and three quarters of the way along are cut."""
    verts, faces = [], []
    for k, (r, z) in enumerate(profile):
        cut = flutes and profile[1][0] * .93 <= r and 0 < k < len(profile) - 1
        for i in range(sides):
            a = 2 * pi * i / sides
            rr = r - (depth * (i % (sides // flutes) == 0) if cut else 0)
            verts.append((x + rr * cos(a), y + rr * sin(a), z))
    for k in range(len(profile) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    faces += [tuple(range(sides))[::-1], tuple(range((len(profile) - 1) * sides, len(profile) * sides))] if closed else []
    return add(name, verts, faces, mat, smooth=sharp)


def tube(name, points, radius, mat, sides=12):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.resolution_u = "3D", radius, sides // 4, 8
    line = curve.splines.new("BEZIER")
    line.bezier_points.add(len(points) - 1)
    for p, (x, y, z) in zip(line.bezier_points, points):
        p.co = (x, -z, y)
        p.handle_left_type = p.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, curve)
    scene.collection.objects.link(obj)
    curve.materials.append(mat)
    return obj


def screw(x, y, z, r=.0034, mat=None):
    turned("screw", x, y, [(r, z), (r, z + .0009), (r * .82, z + .0017), (r * .3, z + .002)], mat or dull, 16)
    a, l, w = random.random() * pi, r * .8, r * .14
    c, s = cos(a), sin(a)
    slab("slot", [(x + u * c - v * s, y + u * s + v * c) for u, v in ((-l, -w), (l, -w), (l, w), (-l, w))], z + .0015, z + .00207, bakelite, 0)


def toggle(x, y, z, up=True):
    turned("nut", x, y, [(.0062, z), (.0062, z + .002), (.0056, z + .0024)], dull, 6, sharp=.2)
    turned("bush", x, y, [(.0042, z + .002), (.0042, z + .0062), (.003, z + .007)], steel, 20)
    tilt, lever = (.42 if up else -.42), []
    for r, d in ((.0014, .004), (.0017, .012), (.0028, .019), (.0031, .0215), (.0022, .0238), (.0004, .0245)):
        lever.append((r, d))
    obj = turned("bat", 0, 0, lever, steel, 16)
    for v in obj.data.vertices:
        px, py, pz = v.co.x, v.co.z, -v.co.y
        v.co = (x + px, -(z + .002 + pz * cos(tilt) - py * sin(tilt)), y + py * cos(tilt) + pz * sin(tilt))


def knob(x, y, z, r, h, angle, pointer=True):
    turned("skirt", x, y, [(r * 1.28, z), (r * 1.28, z + h * .16), (r * 1.18, z + h * .24)], bakelite, 48)
    turned("knob", x, y, [(r, z + h * .2), (r, z + h * .3), (r * .96, z + h * .86), (r * .88, z + h), (r * .3, z + h)], bakelite, 48, 16, r * .09, sharp=.7)
    if pointer:
        c, s, w = sin(angle), cos(angle), r * .07
        slab("mark", [(x + c * a + s * b, y + s * a - c * b) for a, b in ((r * .15, -w), (r * .86, -w), (r * .86, w), (r * .15, w))], z + h, z + h + .0004, ivory, 0)


def lamp(x, y, z, mat, r=.0062):
    turned("lamp-ring", x, y, [(r * 1.45, z), (r * 1.45, z + .003), (r * 1.3, z + .0062), (r * 1.02, z + .0062), (r * 1.0, z + .003)], dull, 32, 16, r * .05)
    turned("lens", x, y, [(r, z + .002), (r, z + .006), (r * .8, z + .0085), (r * .4, z + .0098), (r * .05, z + .0102)], mat, 24)


# --- The panel ----------------------------------------------------------------------------------------------------------------------
FACE = 0
for x in (LEFT, RIGHT):
    slab("plate", rounded(x, H / 2, *PLATE, .010), -.030, FACE, art, .0022)
    for sx in (-1, 1):
        for sy in (-1, 1):
            screw(x + sx * (PLATE[0] / 2 - .0085), H / 2 + sy * (PLATE[1] / 2 - .0085), FACE, .0042, steel)

# Instrument cases: a square-shouldered flange held at its corners, and the bezel. The game draws the face, glass and hands.
for x, y, r in DIALS:
    size = r * 2 + .012
    k = size * .29
    slab("case", [(x + a, y + b) for a, b in ((-size / 2, -k), (-k, -size / 2), (k, -size / 2), (size / 2, -k), (size / 2, k), (k, size / 2), (-k, size / 2), (-size / 2, k))], FACE, FACE + .0045, crackle, .001)
    turned("bezel", x, y, [(r + .0045, FACE + .0045), (r + .0045, FACE + .009), (r + .0032, FACE + .0118), (r + .0008, FACE + .0118), (r - .0012, FACE + .0088), (r - .0012, FACE + .005)], crackle, 64, closed=False)
    for a in (pi / 4, 3 * pi / 4, 5 * pi / 4, 7 * pi / 4):
        d = r + .0105
        turned("ear", x + d * cos(a), y + d * sin(a), [(.0058, FACE), (.0058, FACE + .0036), (.005, FACE + .0045)], crackle, 20)
        screw(x + d * cos(a), y + d * sin(a), FACE + .0045, .0034)
for x, y, r in (DIALS[0], DIALS[1], DIALS[5]):
    knob(x + r * .74 + .004, y - r * .74 - .004, FACE + .004, .0055, .012, 0, False)

# Weapons: selectors, stations, and the guarded switch that lets the pilot drop.
wx, wy = WEAPONS[:2]
TOP = FACE
for i in range(4):
    toggle(wx - .069 + i * .026, wy - .046, TOP, i < 2)
knob(wx - .058, wy + .022, TOP, .0135, .018, -.7)
lamp(wx + .062, wy + .049, TOP, amber)
lamp(wx + .062, wy + .022, TOP, green)
slab("guard-base", rounded(wx + .062, wy - .037, .030, .054, .003), TOP, TOP + .003, dull, .0008)
toggle(wx + .062, wy - .050, TOP + .003, False)
for side in (-1, 1):
    slab("guard-side", [(wx + .062 + side * .0105 + a, wy + b) for a, b in ((-.0012, -.060), (.0012, -.060), (.0012, -.016), (-.0012, -.016))], TOP + .002, TOP + .021, red, .0007)
slab("guard-front", [(wx + .0505, wy - .034), (wx + .0735, wy - .034), (wx + .0735, wy - .015), (wx + .0505, wy - .015)], TOP + .018, TOP + .022, red, .001)
tube("guard-pin", [(wx + .049, wy - .018, TOP + .006), (wx + .075, wy - .018, TOP + .006)], .0017, steel)

# Magnetic indicators and counters: frames only. The game draws what they show.
for px, py, pw, ph, n in ((FLAGS[0], FLAGS[1] - .004, .030, .024, 3), (COUNTERS[0], COUNTERS[1] - .004, .056, .022, 2)):
    gap = .044 if n == 3 else .066
    for i in range(n):
        cx = px + (i - (n - 1) / 2) * gap
        outer, inner = rounded(cx, py, pw, ph, .003), rounded(cx, py, pw - .0065, ph - .0065, .0012)
        m = len(outer)
        add("window", [(x, y, z) for ring, z in ((outer, TOP), (outer, TOP + .0042), (inner, TOP + .0042), (inner, TOP + .0008)) for x, y in ring],
            [(a * m + j, a * m + (j + 1) % m, (a + 1) * m + (j + 1) % m, (a + 1) * m + j) for a in range(3) for j in range(m)], crackle, bevel=.0006, segments=2)

# The chart board on the navigator's knee. Built flat, then laid back towards the eye. The game draws the chart on it.
before = set(scene.collection.objects)
slab("board", rounded(0, 0, .300, .232, .010), -.006, 0, crackle, .0015)
slab("sheet-edge", rounded(0, -.004, .272, .204, .002), 0, .0008, ivory, 0)
slab("clip-plate", rounded(0, .108, .110, .022, .004), 0, .0040, dull, .0009)
slab("clip-jaw", rounded(0, .098, .124, .012, .004), .0030, .0062, steel, .0012)
for x in (-.040, .040):
    turned("rivet", x, .112, [(.0036, .004), (.0034, .0052), (.002, .006)], steel, 20)
for x in (-.142, .142):
    for y in (-.108, .108):
        screw(x, y, 0, .0032)
pencil = turned("pencil", 0, 0, [(.0002, 0), (.0034, .010), (.0034, .118), (.003, .120)], yellow, 6, sharp=.3)
for v in pencil.data.vertices:
    x, y, z = v.co.x, v.co.z, -v.co.y
    v.co = (.1435 + y * .2 - .002, -(.0045 + x), z - .075)
turn, place = BOARD_LEAN, BOARD
for obj in set(scene.collection.objects) - before:
    for v in obj.data.vertices:
        x, y, z = v.co.x, v.co.z, -v.co.y
        y, z = y * cos(turn) + z * sin(turn), -y * sin(turn) + z * cos(turn)
        v.co = (x + place[0], -(z + place[2]), y + place[1])

# --- Turn everything to plain meshes ------------------------------------------------------------------------------------------------
bpy.context.view_layer.update()
graph = bpy.context.evaluated_depsgraph_get()
for obj in list(scene.collection.objects):
    data = bpy.data.meshes.new_from_object(obj.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
    solid = bpy.data.objects.new(obj.name, data)
    scene.collection.objects.link(solid)
    if "smooth" in obj:
        data.set_sharp_from_angle(angle=obj["smooth"])
    bpy.data.objects.remove(obj)
    if not data.uv_layers:
        data.uv_layers.new(name="UVMap")
    uv, is_art = data.uv_layers[0].data, data.materials[0] == art
    for loop in data.loops:
        v = data.vertices[loop.vertex_index].co
        # Artwork is projected straight on. Grain repeats every 4 cm.
        uv[loop.index].uv = ((v.x + W / 2) / W, v.z / H) if is_art else ((v.x + v.y) / .04, (v.z + v.y * .7) / .04)

groups = {}
for obj in scene.collection.objects:
    groups.setdefault(obj.data.materials[0].name, []).append(obj)
joined = {}
for name, objs in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined[name] = bpy.context.view_layer.objects.active
    joined[name].name = joined[name].data.name = name

# --- Contact shading ----------------------------------------------------------------------------------------------------------------
world = bpy.data.worlds.new("bake")
scene.world = world
world.light_settings.distance = .055
work = Path(tempfile.mkdtemp())
shade = bpy.data.images.new("shade", 1536, round(1536 * H / W))
node = art.node_tree.nodes.new("ShaderNodeTexImage")
node.image = shade
art.node_tree.nodes.active = node
bpy.ops.object.select_all(action="DESELECT")
plate = joined["nav-art"]
plate.select_set(True)
bpy.context.view_layer.objects.active = plate
# Only what faces the navigator is baked: the sides of the plates share the projection.
front = plate.copy()
front.data = plate.data.copy()
scene.collection.objects.link(front)
edit = bmesh.new()
edit.from_mesh(front.data)
bmesh.ops.delete(edit, geom=[f for f in edit.faces if -f.normal.y < .7], context="FACES")
edit.to_mesh(front.data)
edit.free()
plate.hide_render = True
bpy.ops.object.select_all(action="DESELECT")
front.select_set(True)
bpy.context.view_layer.objects.active = front
# Higher plates are drawn last, over the panel behind them.
order = sorted(range(len(front.data.polygons)), key=lambda i: -front.data.polygons[i].center.y)
scene.render.bake.margin = 3
scene.cycles.samples = 64
low = front.copy(); low.data = front.data.copy(); scene.collection.objects.link(low)
def bake(obj, keep, clear):
    e = bmesh.new(); e.from_mesh(obj.data)
    bmesh.ops.delete(e, geom=[f for f in e.faces if not keep(-f.calc_center_median().y)], context="FACES")
    e.to_mesh(obj.data); e.free()
    bpy.ops.object.select_all(action="DESELECT"); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="AO", use_clear=clear)
front.hide_render = True
bake(low, lambda z: z < .002, True)
for obj in (front, low):
    bpy.data.objects.remove(obj)
plate.hide_render = False
occlusion = np.array(shade.pixels[:], "f4").reshape(shade.size[1], shade.size[0], 4)[::-1, :, 0]
occlusion = np.asarray(Image.fromarray((np.clip(occlusion, 0, 1) * 255).astype("u1")).filter(ImageFilter.GaussianBlur(1)).resize((4096, round(H * PX)), Image.BICUBIC)) / 255.
art.node_tree.nodes.remove(node)

for name, obj in joined.items():
    if name == "nav-art":
        continue
    layer = obj.data.color_attributes.new("Shade", "FLOAT_COLOR", "POINT")
    obj.data.color_attributes.active_color = layer
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    values = np.empty(len(layer.data) * 4, "f4")
    layer.data.foreach_get("color", values)
    values = values.reshape(-1, 4)
    values[:, :3] = .25 + .75 * np.clip(values[:, :3], 0, 1)
    values[:, 3] = 1
    layer.data.foreach_set("color", values.ravel())

# --- Artwork ------------------------------------------------------------------------------------------------------------------------
size = (4096, round(H * PX))
at = lambda x, y: ((x + W / 2) * PX, (H - y) * PX)
def box(d, x, y, w, h, r, **k):
    (l, t), (r2, b) = at(x - w / 2, y + h / 2), at(x + w / 2, y - h / 2)
    d.rounded_rectangle((l, t, r2, b), r * PX, **k)


FONTS = [ROOT / "scripts/fonts/panel.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"]
font_path = next(str(f) for f in FONTS if os.path.exists(f))
font = lambda mm: ImageFont.truetype(font_path, round(mm / 1000 * PX * 1.95))
WHITE, GREY, BLACK = (226, 224, 210), (112, 119, 122), (30, 32, 34)
image = Image.new("RGB", size, BLACK)
d = ImageDraw.Draw(image)
def text(x, y, words, mm=2.6, fill=WHITE):
    d.text(at(x, y), words, font=font(mm), fill=fill, anchor="mm")
def line(points, mm=.5, fill=WHITE):
    d.line([at(*p) for p in points], fill=fill, width=max(1, round(mm / 1000 * PX)), joint="curve")
for (x, y, r), words in zip(DIALS, ("HEADING", "KNOTS", "HEIGHT  FT x 1000", "RADIO ALT  FT x 100", "GROUND SPEED", "STOPWATCH")):
    text(x, y - .0605, words, 2.3)
for a, words in ((-.7, "SGL"), (.0, "PAIR"), (.7, "RIPPLE")):
    text(wx - .058 + .0275 * sin(a) * 1.08, wy + .022 + .0245 * cos(a), words, 2.0)
    line([(wx - .058 + .0186 * sin(a), wy + .022 + .0186 * cos(a)), (wx - .058 + .021 * sin(a), wy + .022 + .021 * cos(a))])
box(d, wx - .030, wy - .046, .112, .050, .003, outline=WHITE, width=4)
for i in range(4):
    text(wx - .069 + i * .026, wy - .0265, str(i + 1), 2.3)
    text(wx - .069 + i * .026, wy - .066, "SAFE", 1.7)
text(wx - .004, wy - .0145, "STATIONS", 2.0)
text(wx + .032, wy + .049, "RELEASE", 1.9)
text(wx + .030, wy + .022, "BAY OPEN", 1.9)
text(wx + .062, wy - .0045, "CLEAR", 1.9)
text(wx + .062, wy - .071, "HOLD", 2.0)
for i, words in enumerate(("BRAKES", "BAY", "HOOK")):
    text(FLAGS[0] + (i - 1) * .044, FLAGS[1] + .0165, words, 1.75)
for i, words in enumerate(("TO POINT  NM", "TIME  M:S")):
    text(COUNTERS[0] + (i - .5) * .066, COUNTERS[1] + .0155, words, 1.9)
text(LEFT, .017, "NAVIGATOR", 2.6)
line([(LEFT - .06, .017), (LEFT - .022, .017)]); line([(LEFT + .022, .017), (LEFT + .06, .017)])

# Age: uneven sun, handling at the edges and round the controls, scratches down to primer and metal, dust in the corners.
pixels = np.asarray(image, "f4") / 255
def clouds(cells):
    small = Image.fromarray((rng.random((max(2, round(cells * H / W)), cells)) * 255).astype("u1"))
    return np.asarray(small.resize(size, Image.BICUBIC), "f4") / 255 - .5
tone = 1 + .13 * clouds(5) + .10 * clouds(21) + .07 * clouds(160) + .05 * clouds(900)
pixels *= tone[..., None]
wear = Image.new("L", size, 0)
w = ImageDraw.Draw(wear)
def edge_chips(x0, y0, x1, y1, count, reach=.0012):
    for _ in range(count):
        t = random.random(); (px, py) = at(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
        r = random.random() ** 3 * reach * PX + 1
        w.polygon([(px + r * random.uniform(.4, 1.3) * cos(a), py + r * random.uniform(.4, 1.3) * sin(a)) for a in np.linspace(0, 6.28, 9)[:-1]], fill=random.randint(120, 255))
for x in (LEFT, RIGHT):
    l, r, b, t = x - PLATE[0] / 2, x + PLATE[0] / 2, 0, H
    for a in ((l, b, r, b), (l, t, r, t), (l, b, l, t), (r, b, r, t)):
        edge_chips(*a, 34)
for _ in range(260):
    x, y = random.uniform(-W / 2, W / 2), random.uniform(0, H)
    a, l = random.gauss(.4, .8), random.random() ** 3 * .03 + .002
    w.line([at(x, y), at(x + l * cos(a), y + l * sin(a))], fill=random.randint(30, 130), width=random.choice((1, 1, 2)))
wear = np.asarray(wear.filter(ImageFilter.GaussianBlur(.7)), "f4")[..., None] / 255
pixels = pixels * (1 - wear) + np.array([.50, .49, .45]) * wear
dirt = np.clip(1 - occlusion, 0, 1)[..., None]
pixels *= (.10 + .90 * occlusion[..., None] ** 1.35)
pixels += dirt * np.clip(clouds(300)[..., None] + .1, 0, 1) * np.array([.05, .043, .032])
albedo = Image.fromarray((np.clip(pixels, 0, 1) * 255).astype("u1"))
albedo.save(work / "nav-art.jpg", quality=86)
# Roughness in green and metal in blue: worn paint shines, dust does not.
rough = np.clip(.60 + .16 * clouds(60) + .10 * clouds(700) - .22 * wear[..., 0] + .22 * dirt[..., 0], .25, .95)
Image.fromarray((np.dstack([np.zeros_like(rough), rough, .85 * wear[..., 0]]) * 255).astype("u1")).resize((2048, round(size[1] / 2)), Image.LANCZOS).save(work / "nav-art-finish.jpg", quality=82)

nodes, links, shader = art.node_tree.nodes, art.node_tree.links, art.node_tree.nodes["Principled BSDF"]
colour, surface, split = nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeSeparateColor")
colour.image, surface.image = bpy.data.images.load(str(work / "nav-art.jpg")), bpy.data.images.load(str(work / "nav-art-finish.jpg"))
surface.image.colorspace_settings.name = "Non-Color"
links.new(colour.outputs["Color"], shader.inputs["Base Color"])
links.new(surface.outputs["Color"], split.inputs["Color"])
links.new(split.outputs["Green"], shader.inputs["Roughness"])
links.new(split.outputs["Blue"], shader.inputs["Metallic"])
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_image_format="AUTO", export_vertex_color="ACTIVE", export_all_vertex_colors=False)
print("panel", sum(len(o.data.loop_triangles) or len(o.data.polygons) for o in scene.collection.objects), "faces,", OUT.stat().st_size, "bytes")
