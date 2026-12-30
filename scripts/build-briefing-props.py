#!/usr/bin/env python3
"""Renders the start menu's desk, manila folder, typed sheet, charts, slip and small objects with Blender's Cycles.

Usage: python3 scripts/build-briefing-props.py <folder with moray.png> <output folder> [prop ...]
Needs bpy, numpy, scipy and Pillow. Every surface is made here, so nothing carries an outside licence but the charts' OS data.
One even light, from the upper left, is used throughout, so that separate pictures sit together. The pool of lamplight and the vignette are in areaSelect.css.
"""
import math, os, pathlib, sys
import bpy
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

CHARTS, OUT, ONLY = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3:]
TMP = pathlib.Path("/tmp/briefing-props"); TMP.mkdir(exist_ok=True); OUT.mkdir(parents=True, exist_ok=True)
blur = ndimage.gaussian_filter

def noise(rng, h, w, size, octaves=4):
    total, gain = np.zeros((h, w), np.float32), 1.
    for _ in range(octaves):
        gh, gw = max(2, int(h / size) + 2), max(2, int(w / size) + 2)
        total += gain * ndimage.zoom(rng.normal(size=(gh, gw)).astype(np.float32), (h / (gh - 1.001), w / (gw - 1.001)), order=3, mode="nearest", grid_mode=False)[:h, :w]
        size, gain = max(1.5, size / 2.3), gain * .55
    return (total - total.mean()) / total.std()

def fibres(rng, h, w, count, length, dark):
    image = Image.new("L", (w * 2, h * 2), 0); draw = ImageDraw.Draw(image)
    for _ in range(count):
        x, y, a, n = rng.uniform(0, w * 2), rng.uniform(0, h * 2), rng.uniform(0, 6.3), rng.uniform(.3, 1) * length
        bend, pts = rng.normal(0, .25), []
        for _ in range(7): pts.append((x, y)); x += n / 3 * math.cos(a); y += n / 3 * math.sin(a); a += bend
        draw.line(pts, fill=int(rng.uniform(.3, 1) * 255), width=2)
    return np.asarray(image.resize((w, h), 1), np.float32) / 255 * dark

def edge_distance(h, w):
    y, x = np.mgrid[0:h, 0:w]
    return np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)).astype(np.float32)

def grime(rng, h, w, amount):
    """Handling dirt: darkest at the edges and corners, then thumb smears, foxing and a few drips."""
    d, n = edge_distance(h, w), noise(rng, h, w, 90)
    edge = np.exp(-d / (20 + 9 * np.clip(n, -1.5, 2))) * .5
    y, x = np.mgrid[0:h, 0:w]
    corner = sum(np.exp(-np.hypot((x - cx) / 95, (y - cy) / 80)) * k for cx, cy, k in ((0, h, .35), (w, h, .6), (w, 0, .3), (0, 0, .25)))
    smear = np.clip(noise(rng, h, w, 110) - 1.1, 0, 3) * np.clip(noise(rng, h, w, 9, 3) * .7 + .4, 0, 2) * .11
    foxing = np.zeros((h, w), np.float32)
    for _ in range(46): foxing[rng.integers(h), rng.integers(w)] = rng.uniform(.3, 1)
    foxing = sum(blur(foxing, s) * s * s * k for s, k in ((2.2, 2.2), (5, 1.2)))
    return np.clip((edge + corner * (.7 + .3 * n) + smear + foxing * .3) * amount, 0, .85)

def ring(rng, h, w, cx, cy, r):
    y, x = np.mgrid[0:h, 0:w]; a = np.arctan2(y - cy, x - cx); q = np.hypot(x - cx, y - cy)
    wobble = r + 2.5 * np.sin(a * 2 + 1) + 1.2 * np.sin(a * 5)
    line = np.exp(-((q - wobble) / 3.2) ** 2) + .55 * np.exp(-((q - wobble + 9) / 6) ** 2)
    return np.clip(line * (.55 + .45 * np.sin(a + .6)) * (.8 + .25 * noise(rng, h, w, 25)) + .09 * (q < wobble), 0, 1)

def outline(rng, h, w, corner, ragged):
    """Alpha of a sheet with soft worn corners and edges that are not ruler straight."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); m = 5
    qx, qy = np.abs(x - w / 2) - (w / 2 - m - corner), np.abs(y - h / 2) - (h / 2 - m - corner)
    d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - corner
    return np.clip(.5 - (d + ragged * noise(rng, h, w, 45, 5)), 0, 1)

def stain(colour, mask, tint): return colour * (1 - mask[..., None] * (1 - np.array(tint, np.float32)))

def save(name, colour, alpha=None):
    a = np.clip(colour, 0, 1)
    if alpha is not None: a = np.dstack([a, alpha])
    Image.fromarray((a * 255 + .5).astype(np.uint8)).save(TMP / f"{name}.png"); return str(TMP / f"{name}.png")

def scene(width, height, view, samples=48):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = "CYCLES"; s.cycles.device = "CPU"; s.cycles.samples = samples; s.cycles.use_denoising = True
    s.render.resolution_percentage = int(os.environ.get("DRAFT", 100))  # DRAFT=50 for a quick look
    s.render.resolution_x, s.render.resolution_y, s.render.film_transparent = width, height, True
    s.view_settings.view_transform = "Standard"; s.render.image_settings.file_format = "PNG"; s.render.image_settings.color_mode = "RGBA"
    s.world = bpy.data.worlds.new("w"); s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (.62, .72, .85, 1); s.world.node_tree.nodes["Background"].inputs[1].default_value = .42
    cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = view
    o = bpy.data.objects.new("c", cam); o.location = (0, 0, 20); s.collection.objects.link(o); s.camera = o
    lamp = bpy.data.lights.new("l", "SUN"); lamp.energy = 2.75; lamp.angle = .16; lamp.color = (1, .93, .82)
    l = bpy.data.objects.new("l", lamp); l.location = (-6, 6, 7.5); l.rotation_euler = (-l.location).to_track_quat("-Z", "Y").to_euler(); s.collection.objects.link(l)
    return s

def catcher():
    bpy.ops.mesh.primitive_plane_add(size=60); bpy.context.object.is_shadow_catcher = True

def material(name, image, bump=None, strength=.2, distance=.01, rough=.85, metal=0, colour=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if colour: b.inputs["Base Color"].default_value = (*colour, 1)
    if image:
        i = t.nodes.new("ShaderNodeTexImage"); i.image = bpy.data.images.load(image); i.extension = "EXTEND"
        t.links.new(i.outputs[0], b.inputs["Base Color"]); t.links.new(i.outputs[1], b.inputs["Alpha"])
    if bump:
        i = t.nodes.new("ShaderNodeTexImage"); i.image = bpy.data.images.load(bump); i.image.colorspace_settings.name = "Non-Color"; i.extension = "EXTEND"
        n = t.nodes.new("ShaderNodeBump"); n.inputs["Strength"].default_value = strength; n.inputs["Distance"].default_value = distance
        t.links.new(i.outputs[0], n.inputs["Height"]); t.links.new(n.outputs[0], b.inputs["Normal"])
    return m

def sheet(w, h, lift, mat, cells=220, z=.012):
    """A sheet w by h, raised at each point by lift(u, v), with u and v from 0 to 1 and v upwards."""
    nx, ny = cells, max(8, int(cells * h / w)); u, v = np.meshgrid(np.linspace(0, 1, nx + 1), np.linspace(0, 1, ny + 1))
    up = z + np.maximum(0, lift(u, v)); verts = np.stack([(u - .5) * w, (v - .5) * h, up], -1).reshape(-1, 3)
    k = np.arange((nx + 1) * (ny + 1)).reshape(ny + 1, nx + 1); faces = np.stack([k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]], -1).reshape(-1, 4)
    mesh = bpy.data.meshes.new("s"); mesh.from_pydata(verts.tolist(), [], faces.tolist())
    layer = mesh.uv_layers.new(); loops = faces.reshape(-1); layer.data.foreach_set("uv", np.stack([u.reshape(-1)[loops], v.reshape(-1)[loops]], -1).astype(np.float32).reshape(-1))
    mesh.shade_smooth(); mesh.materials.append(mat); o = bpy.data.objects.new("s", mesh); bpy.context.scene.collection.objects.link(o); return o

def render(name, quality=84, opaque=False, finish=None):
    s = bpy.context.scene; s.render.filepath = str(TMP / f"r_{name}.png"); bpy.ops.render.render(write_still=True)
    image = Image.open(s.render.filepath)
    if opaque: image = image.convert("RGB")
    if finish: image = finish(image)
    image.save(OUT / f"{name}.webp", quality=quality, method=6, alpha_quality=80); print(name, image.size, (OUT / f"{name}.webp").stat().st_size // 1024, "kB", flush=True)

def card(rng, h, w, base, fleck, mottle=.018, fibre=.10):
    c = np.ones((h, w, 3), np.float32) * np.array(base, np.float32)
    c *= 1 + mottle * .5 * noise(rng, h, w, 160)[..., None] + .012 * noise(rng, h, w, 3, 2)[..., None]
    c = stain(c, fibres(rng, h, w, w * h // 500, 16, fibre), fleck)
    return c + fibres(rng, h, w, w * h // 700, 14, fibre * .5)[..., None]

BROWN = (.52, .38, .2)

def desk():
    rng, h, w = np.random.default_rng(1), 1125, 1800
    grain = noise(rng, h, w, 7, 3); c = np.ones((h, w, 3)) * np.array([.13, .165, .13]); c *= 1 + .09 * noise(rng, h, w, 260)[..., None] + .07 * grain[..., None]
    scratch = Image.new("L", (w, h), 0); draw = ImageDraw.Draw(scratch)
    for _ in range(170):
        x, y, a, n = rng.uniform(0, w), rng.uniform(0, h), rng.normal(.4, .7), rng.exponential(70); draw.line([(x, y), (x + n * math.cos(a), y + n * math.sin(a))], fill=int(rng.uniform(20, 120)), width=1)
    scratch = blur(np.asarray(scratch, np.float32) / 255, .6); c += scratch[..., None] * np.array([.11, .11, .085])
    dust = (rng.random((h, w)) > .9993).astype(np.float32); c += blur(dust, .8)[..., None] * .35
    c = c * (1 - .45 * ring(rng, h, w, 1660, 150, 92)[..., None]) + .02 * ring(rng, h, w, 1590, 960, 90)[..., None]
    height = save("desk_h", np.repeat((.5 + .12 * grain - .4 * scratch)[..., None], 3, 2))
    s = scene(w, h, 12.6); sheet(12.6, 7.875, lambda u, v: 0 * u, material("d", save("desk", c), height, .55, .02, .48), 8); render("desk", 72, True)

def folder():
    rng, h, w = np.random.default_rng(2), 1000, 1700
    c = card(rng, h, w, (.80, .69, .49), (.50, .36, .2), .03, .2)
    dirt = grime(rng, h, w, 1.05); c = stain(c, dirt, BROWN)
    y, x = np.mgrid[0:h, 0:w]; mid = x / w - .455; score = np.exp(-(mid * w / 3) ** 2) + .5 * np.exp(-((np.abs(mid) * w - 13) / 2) ** 2)
    c = stain(c, .5 * score, (.5, .36, .2)); wear = np.exp(-edge_distance(h, w) / 5) * np.clip(noise(rng, h, w, 18) + .2, 0, 2) * .35; c = c * (1 - wear[..., None]) + wear[..., None] * np.array([.93, .84, .66])
    crease = Image.new("L", (w, h), 0); draw = ImageDraw.Draw(crease)
    for line in ([(1700, 130), (1590, 0)], [(0, 890), (70, 1000)], [(1180, 0), (1240, 60)], [(0, 300), (46, 340), (60, 420)]): draw.line(line, fill=255, width=3)
    crease = blur(np.asarray(crease, np.float32) / 255, 1.2); c = c * (1 - .25 * crease[..., None]) + .16 * crease[..., None]
    height = save("folder_h", np.repeat((.5 + .05 * noise(rng, h, w, 4, 3) + .05 * noise(rng, h, w, 40) - .4 * score + .3 * crease)[..., None], 3, 2))
    scene(w, h, 12.5); catcher(); m = material("f", save("folder", c, outline(rng, h, w, 16, .5)), height, .5, .02); low = np.random.default_rng(5).uniform(0, 6, 4)
    sheet(12, 12 * h / w * .99, lambda u, v: .035 + .02 * np.sin(u * 7 + low[0]) * np.sin(v * 5 + low[1]) + .25 * np.maximum(0, u + v - 1.75) ** 1.5 + .09 * np.maximum(0, .22 - u - v) - .03 * np.exp(-((u - .455) * 60) ** 2), m, 300); render("folder", 80)

def tab():
    rng, h, w = np.random.default_rng(3), 220, 560
    c = card(rng, h, w, (.82, .71, .505), (.50, .36, .2), .03, .2); c = stain(c, grime(rng, h, w, .55) * np.linspace(1, .2, h)[:, None], BROWN)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); inset = 6 + 34 * np.clip(y / h, 0, 1) ** 1.3 * 0 + 30 * (1 - np.clip(y / (h * .8), 0, 1)) ** 2
    alpha = np.clip(np.minimum(np.minimum(x - inset, w - inset - x), y - 6 - 22 * np.clip(1 - np.minimum(x - inset, w - inset - x) / 26, 0, 1) ** 2), 0, 1)
    height = save("tab_h", np.repeat((.5 + .06 * noise(rng, h, w, 4, 3))[..., None], 3, 2)); scene(w, h, 4.2); catcher()
    sheet(4.05, 4.05 * h / w, lambda u, v: .03 + .02 * v + 0 * u, material("t", save("tab", c, alpha), height, .5, .02), 60); render("tab", 82)

def paper(name, seed, base, w, h, dirt, ringed):
    rng = np.random.default_rng(seed); c = card(rng, h, w, base, (.72, .62, .45), .012, .07)
    c = stain(c, grime(rng, h, w, dirt), (.62, .47, .27))
    if ringed: c = stain(c, .62 * ring(rng, h, w, int(w * .87), int(h * .16), 112), (.55, .36, .17))
    y, x = np.mgrid[0:h, 0:w]; fold = np.exp(-((y - h * .5) / 1.6) ** 2); c = stain(c, fold * .22, (.55, .45, .3)); wide = np.exp(-((y - h * .5) / 9) ** 2)
    c *= 1 + (.02 * np.sign(y - h * .5) * wide)[..., None]
    height = save(name + "_h", np.repeat((.5 + .035 * noise(rng, h, w, 3, 2) + .05 * noise(rng, h, w, 130, 3) - .25 * fold)[..., None], 3, 2))
    scene(w, h, 8.5); catcher(); m = material(name, save(name, c, outline(rng, h, w, 3, .35)), height, .45, .03)
    sheet(8, 8 * h / w * .985, lambda u, v: .03 + .025 * np.abs(v - .5) + .02 * np.sin(u * 5 + 1) * np.sin(v * 4) + 1.9 * np.maximum(0, u - v - .72) ** 2, m, 260); render(name, 80)

def chart():
    name, rng = "moray", np.random.default_rng(11); flat = Image.open(CHARTS / f"{name}.png").convert("RGB")
    w, h = 1600, round(1600 * flat.height / flat.width); c = np.asarray(flat.resize((w, h), 3), np.float32) / 255
    c = c * .93 + .045 * np.array([1, .93, .75]); c *= 1 + .010 * noise(rng, h, w, 3, 2)[..., None]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); panels, wear, facet = [], np.zeros((h, w), np.float32), np.zeros((h, w), np.float32)
    # Folded in four across and in half: the ink has rubbed away along the folds, most of all where two cross.
    for k, at in enumerate((.25, .5, .75)):
        d = np.abs(x - w * at + .8 * np.sin(y / 50 + k)); wear += np.exp(-(d / 1.7) ** 2) * (.6 + .4 * np.clip(noise(rng, h, w, 20), -1, 1)); facet += (1 if k % 2 else -1) * np.maximum(0, 1 - d / (w * .125)) * .5
    d = np.abs(y - h * .5 + .8 * np.sin(x / 60)); wear += np.exp(-(d / 1.7) ** 2) * (.6 + .4 * np.clip(noise(rng, h, w, 20), -1, 1)); facet -= np.maximum(0, 1 - d / (h * .25)) * .5
    for at in (.25, .5, .75): q = np.hypot(x - w * at, y - h * .5); wear += np.exp(-(q / 7) ** 2) * np.clip(noise(rng, h, w, 6) + 1, 0, 2)
    wear = np.clip(wear, 0, 1); c = c * (1 - .72 * wear[..., None]) + .72 * wear[..., None] * np.array([.90, .86, .74])
    around = blur(wear, 7); c = stain(c, np.clip(around * 1.3, 0, .4), (.7, .6, .42)); c = stain(c, grime(rng, h, w, .75), (.6, .46, .27)); c = stain(c, .6 * ring(rng, h, w, int(w * .60), int(h * .16), 100), (.55, .36, .17))
    height = save(name + "_h", np.repeat((.5 + .02 * noise(rng, h, w, 3, 2) + .05 * noise(rng, h, w, 110, 3) - .22 * np.clip(wear, 0, 1))[..., None], 3, 2))
    lift = ndimage.zoom(facet, .25, order=1)
    def up(u, v): return .10 + .11 * lift[np.clip(((1 - v) * lift.shape[0]).astype(int), 0, lift.shape[0] - 1), np.clip((u * lift.shape[1]).astype(int), 0, lift.shape[1] - 1)]
    scene(w, h, 9); sheet(9.02, 9.02 * h / w, up, material(name, save(name, c), height, .45, .03, .7), 400); render("chart-" + name, 76, True)

def slip():
    rng, h, w = np.random.default_rng(21), 210, 1000
    c = card(rng, h, w, (.60, .085, .06), (.28, .02, .02), .03, .12); d = edge_distance(h, w)
    wear = np.clip(np.exp(-(d - 5) / 4) * np.clip(noise(rng, h, w, 14) + .15, 0, 2) * .8 + np.clip(noise(rng, h, w, 5, 3) - 2.5, 0, 1) * .25, 0, 1); c = c * (1 - wear[..., None]) + wear[..., None] * np.array([.86, .73, .6])
    c = stain(c, grime(rng, h, w, .6), (.4, .3, .25)); height = save("slip_h", np.repeat((.5 + .05 * noise(rng, h, w, 4, 3) - .1 * wear)[..., None], 3, 2)); scene(w, h, 8.4); catcher()
    sheet(8, 8 * h / w * .9, lambda u, v: .05 + .05 * (2 * u - 1) ** 2 + .02 * v, material("sl", save("slip", c, outline(rng, h, w, 7, .5)), height, .5, .02, .62), 160); render("slip", 84)

def wire(points, radius, mat):
    curve = bpy.data.curves.new("w", "CURVE"); curve.dimensions = "3D"; curve.bevel_depth = radius; curve.bevel_resolution = 6; p = curve.splines.new("NURBS"); p.points.add(len(points) - 1)
    for q, at in zip(p.points, points): q.co = (*at, 1)
    p.use_endpoint_u = True; p.order_u = 3; curve.resolution_u = 12; curve.materials.append(mat); o = bpy.data.objects.new("w", curve); bpy.context.scene.collection.objects.link(o); return o

def clip():
    def arc(cx, cy, r, a, b, n=9): return [(cx + r * math.cos(math.radians(a + (b - a) * i / (n - 1))), cy + r * math.sin(math.radians(a + (b - a) * i / (n - 1))), 0) for i in range(n)]
    s = scene(160, 380, 3.8); catcher(); m = material("m", None, rough=.28, metal=1, colour=(.62, .62, .6))
    path = [(-.30, -.55, 0)] + [(-.30, .6, 0)] + arc(.02, .9, .32, 180, 0) + [(.34, .4, 0), (.34, -.8, 0)] + arc(-.08, -1.05, .42, 0, -180) + [(-.5, -.4, 0), (-.5, .9, 0)] + arc(-.02, 1.2, .48, 180, 0) + [(.46, .6, 0), (.46, -.45, 0)]
    wire([(x, y, .09 + .03 * math.sin(y)) for x, y, _ in path], .055, m); render("clip", 88)

def pencil():
    s = scene(1300, 150, 10.4); catcher(); rng = np.random.default_rng(4); lie = (0, math.pi / 2, 0)
    paint = np.ones((64, 512, 3)) * np.array([.55, .05, .035]); chips = noise(rng, 64, 512, 7) > 2.1; paint[chips] = (.7, .52, .32)
    red = material("r", save("pencil", paint), rough=.35); wood = material("w", None, rough=.8, colour=(.62, .42, .24)); lead = material("g", None, rough=.45, colour=(.42, .02, .015)); brass = material("b", None, rough=.3, metal=1, colour=(.72, .52, .24))
    def barrel(r1, r2, x1, x2, mat, sides=6):
        bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=r1, radius2=r2, depth=x2 - x1, location=((x1 + x2) / 2, 0, .27), rotation=lie); bpy.context.object.data.materials.append(mat)
        if sides > 8: bpy.ops.object.shade_smooth()
    barrel(.25, .25, -4.7, 3.5, red); barrel(.245, .1, 3.5, 4.35, wood, 40); barrel(.1, .03, 4.35, 4.75, lead, 24); barrel(.26, .26, -4.95, -4.65, brass, 40); render("pencil", 86)

def wax(name, strokes, width, height, thick, colour, seed, scale=1):
    """Marks made by hand with a chinagraph pencil: thick soft wax that catches on the paper's grain, skips, and leaves crumbs."""
    rng, k = np.random.default_rng(seed), 2; h, w = height * k, width * k
    laid, y, x = np.zeros((h, w), np.float32), *np.mgrid[0:h, 0:w].astype(np.float32)
    tooth = noise(rng, h, w, 1.5 * k, 2) * .8 + noise(rng, h, w, 5 * k, 2) * .3
    for stroke in strokes:
        p = np.array(stroke, float) * k; seg = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; n = max(12, int(seg[-1] / 5)); t = np.linspace(0, seg[-1], n)
        # A smooth path through the points, with the small wander of a hand.
        q = np.stack([ndimage.gaussian_filter1d(np.interp(t, seg, p[:, i]), 2.4, mode="nearest") for i in (0, 1)], 1)
        q[0], q[-1] = p[0], p[-1]; q += ndimage.gaussian_filter1d(rng.normal(size=(n, 2)), 7, axis=0, mode="nearest") * 6 * k
        u = np.linspace(0, 1, n); press = (.80 + .28 * np.interp(u, [0, .1, .5, .85, 1], [1.1, .8, .55, .2, -.6]) + ndimage.gaussian_filter1d(rng.normal(size=n), 6, mode="nearest") * .5)
        for i in range(n - 1):
            half = thick * k * .5 * (.42 + .62 * press[i]); a, b = q[i], q[i + 1]; lo = np.maximum(np.minimum(a, b) - half - 6, 0).astype(int); hi = np.maximum(a, b) + half + 6
            box = np.s_[lo[1]:int(hi[1]), lo[0]:int(hi[0])]; d = b - a; along = np.clip(((x[box] - a[0]) * d[0] + (y[box] - a[1]) * d[1]) / max(1e-6, d @ d), 0, 1)
            off = np.hypot(x[box] - a[0] - along * d[0], y[box] - a[1] - along * d[1]) / half
            # Wax piles up a little towards each side of the line.
            ink = press[i] * (1.12 + .22 * np.clip(off, 0, 1) ** 2) * np.clip((1.04 - off) * 5, 0, 1); laid[box] = np.maximum(laid[box], ink)
    near = blur((laid > .1).astype(np.float32), thick * k * .35); crumbs = (rng.random((h, w)) > .9988) * np.clip(near * 1.4, 0, 1) * (laid < .1)
    cover = np.clip((laid * 1.25 - .52 - tooth * .40) * 1.7, 0, 1) * (laid > .02); cover = np.maximum(blur(cover, .8), np.clip(blur(crumbs.astype(np.float32), 1.3) * 7, 0, .8))
    body = 1 + .06 * tooth + .10 * noise(rng, h, w, 14 * k, 2)
    out = np.dstack([np.clip(np.array(colour) * body[..., None], 0, 1), cover * .94]); image = Image.fromarray((out * 255 + .5).astype(np.uint8)).resize((round(width * scale), round(height * scale)), 1)
    image.save(OUT / f"{name}.webp", quality=84, method=6, alpha_quality=85); print(name, image.size, (OUT / f"{name}.webp").stat().st_size // 1024, "kB", flush=True)

RED_WAX, BLUE_WAX = (.60, .09, .07), (.10, .14, .27)

def ark_name():
    """ARK ROYAL in a navigator's quick capitals. Each letter is written by its own strokes, never the same way twice."""
    A = lambda x, y: [[(x, y + 101), (x + 17, y + 52), (x + 37, y - 2)], [(x + 36, y + 1), (x + 52, y + 49), (x + 70, y + 104)], [(x + 12, y + 66), (x + 60, y + 60)]]
    R = lambda x, y: [[(x + 3, y), (x + 1, y + 50), (x, y + 103)], [(x - 5, y + 5), (x + 34, y - 2), (x + 52, y + 20), (x + 38, y + 46), (x + 4, y + 54), (x + 30, y + 74), (x + 62, y + 105)]]
    lean = lambda strokes: [[(x + (105 - y) * .20, y - (x - 380) * .035) for x, y in stroke] for stroke in strokes]
    return wax("mark-ark-name", lean([
        *A(24, 40), *R(122, 44), [(208, 38), (207, 92), (204, 143)], [(262, 40), (236, 68), (209, 94)], [(221, 84), (243, 112), (270, 146)],
        *R(334, 40), [(448, 48), (420, 58), (408, 92), (420, 130), (448, 140), (474, 118), (478, 80), (462, 50), (436, 47)],
        [(500, 38), (513, 64), (528, 86)], [(566, 32), (546, 62), (526, 92), (515, 146)], *A(568, 42), [(668, 34), (666, 90), (663, 141), (690, 139), (712, 133)]]), 760, 190, 15, RED_WAX, 31)

# Capitals as they are written, stroke by stroke, in a box 60 wide and 100 high.
LETTERS = {
    "A": [[(2, 100), (18, 50), (31, 0)], [(30, 2), (43, 48), (57, 101)], [(11, 64), (50, 60)]],
    "B": [[(6, 1), (5, 50), (4, 100)], [(2, 4), (36, 2), (44, 22), (34, 42), (6, 48)], [(8, 47), (44, 52), (54, 74), (40, 97), (2, 100)]],
    "D": [[(6, 0), (5, 50), (4, 100)], [(0, 3), (34, 8), (55, 38), (52, 70), (30, 96), (0, 100)]],
    "E": [[(50, 1), (6, 3), (5, 50), (4, 98), (52, 97)], [(6, 50), (42, 47)]],
    "F": [[(50, 1), (6, 3), (5, 50), (3, 101)], [(6, 48), (40, 45)]],
    "G": [[(50, 15), (32, 1), (10, 20), (3, 55), (16, 92), (38, 98), (54, 82), (54, 58)], [(32, 58), (60, 56)]],
    "H": [[(5, 0), (4, 50), (3, 100)], [(52, 0), (52, 50), (54, 101)], [(4, 52), (52, 48)]],
    "I": [[(14, 0), (13, 50), (12, 100)]],
    "K": [[(6, 0), (5, 50), (3, 100)], [(52, 2), (28, 32), (6, 56)], [(20, 44), (38, 72), (58, 101)]],
    "L": [[(6, 0), (5, 50), (4, 98), (28, 98), (50, 95)]],
    "M": [[(2, 100), (6, 50), (10, 0)], [(10, 1), (22, 36), (34, 66)], [(34, 66), (46, 34), (59, 0)], [(59, 1), (62, 50), (67, 101)]],
    "N": [[(4, 100), (5, 50), (6, 0)], [(6, 1), (30, 50), (53, 99)], [(53, 99), (54, 50), (54, -2)]],
    "O": [[(34, 0), (12, 14), (2, 50), (14, 90), (32, 100), (52, 82), (58, 46), (46, 10), (28, 1)]],
    "P": [[(6, 0), (5, 50), (4, 101)], [(1, 4), (38, 1), (52, 24), (40, 50), (6, 56)]],
    "R": [[(6, 0), (5, 50), (4, 101)], [(1, 5), (36, 0), (50, 22), (38, 46), (6, 53), (30, 74), (57, 102)]],
    "S": [[(50, 13), (32, 0), (10, 12), (10, 34), (32, 48), (52, 66), (48, 90), (26, 101), (4, 88)]],
    "T": [[(0, 4), (28, 2), (58, 0)], [(29, 2), (28, 50), (26, 101)]],
    "U": [[(4, 0), (3, 50), (10, 88), (28, 101), (46, 88), (53, 50), (54, -1)]],
    "W": [[(0, 0), (8, 50), (17, 99)], [(17, 99), (28, 60), (36, 28)], [(36, 28), (46, 64), (56, 99)], [(56, 99), (66, 50), (74, -2)]],
    "Y": [[(2, 0), (14, 26), (28, 48)], [(56, -2), (40, 32), (22, 100)]],
}
WHITE_WAX, YELLOW_WAX, SCARLET_WAX = (.93, .92, .86), (.95, .78, .30), (.93, .33, .22)

def written(name, words, colour, seed):
    """Words on the state board. Every letter is written afresh: its size, slope and place all wander, so no two are alike."""
    rng, strokes, at = np.random.default_rng(seed), [], 24.
    for k, letter in enumerate(words):
        if letter == " ": at += 50; continue
        wide, tall, slope, drop = rng.normal(.98, .07), rng.normal(1, .05), rng.normal(.17, .035), rng.normal(0, 3) - k * rng.uniform(.2, .9)
        for stroke in LETTERS[letter]:
            strokes.append([(at + x * wide + (100 - y) * slope + rng.normal(0, 1.8), 26 + drop + (100 - (100 - y) * tall) + rng.normal(0, 1.8)) for x, y in stroke])
        at += max(x for stroke in LETTERS[letter] for x, _ in stroke) * wide + rng.normal(18, 2.5)
    wax("word-" + name, strokes, int(at + 24), 150, 13, colour, seed, .6)

def board():
    """A slip of hardboard painted black, as hung in rows in an operations room. The wax of earlier days has never quite come off."""
    rng, h, w = np.random.default_rng(41), 420, 1300
    c = np.ones((h, w, 3), np.float32) * np.array([.075, .085, .085]); c *= 1 + .10 * noise(rng, h, w, 200)[..., None] + .05 * noise(rng, h, w, 3, 2)[..., None]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    # Rubbed out with a cloth, side to side.
    wiped = np.clip(ndimage.gaussian_filter(rng.normal(size=(h, w)).astype(np.float32), (3, 60)) * 13 + .35 * noise(rng, h, w, 90), 0, 1.6) * np.exp(-((y - h / 2) / (h * .42)) ** 4)
    c += wiped[..., None] * np.array([.05, .05, .045])
    scratch = Image.new("L", (w, h), 0); draw = ImageDraw.Draw(scratch)
    for _ in range(60):
        px, py, a, n = rng.uniform(0, w), rng.uniform(0, h), rng.normal(0, .6), rng.exponential(45); draw.line([(px, py), (px + n * math.cos(a), py + n * math.sin(a))], fill=int(rng.uniform(30, 130)), width=1)
    scratch = blur(np.asarray(scratch, np.float32) / 255, .6); c += scratch[..., None] * .16
    d = edge_distance(h, w); chipped = np.clip(np.exp(-(d - 5) / 3.5) * np.clip(noise(rng, h, w, 16) + .1, 0, 2), 0, 1); c = c * (1 - chipped[..., None]) + chipped[..., None] * np.array([.36, .25, .15])
    for cx in (34, w - 34):
        q = np.hypot(x - cx, y - h / 2); c = np.where((q < 11)[..., None], np.array([.02, .02, .02]), c); c += (np.exp(-((q - 13) / 2) ** 2) * .13)[..., None]
    height = save("board_h", np.repeat((.5 + .05 * noise(rng, h, w, 4, 3) - .2 * scratch - .15 * chipped)[..., None], 3, 2)); scene(w, h, 8.4); catcher()
    sheet(8, 8 * h / w * .94, lambda u, v: .10 + 0 * u, material("bd", save("board", c, outline(rng, h, w, 5, .3)), height, .4, .02, .5), 60); render("board", 82)

WORDS = {"normal": ("NORMAL", WHITE_WAX), "raised": ("RAISED", YELLOW_WAX), "high": ("HIGH", SCARLET_WAX), "ready": ("READY", WHITE_WAX), "ready-2": ("READY", WHITE_WAX), "ready-3": ("READY", WHITE_WAX),
         "airborne": ("AIRBORNE", YELLOW_WAX), "turning": ("REFUELLING", YELLOW_WAX), "patrol": ("ON PATROL", WHITE_WAX), "short": ("ONE SHORT", SCARLET_WAX), "shorter": ("SHORT", SCARLET_WAX), "lost": ("LOST", SCARLET_WAX),
         "low": ("FEW BOMBS", YELLOW_WAX), "unseen": ("NOT SEEN", WHITE_WAX), "near": ("IN AREA", YELLOW_WAX), "gone": ("GONE", WHITE_WAX), "sunk": ("SUNK", SCARLET_WAX)}

def words():
    for k, (name, (text, colour)) in enumerate(WORDS.items()): written(name, text, colour, 50 + k)

PROPS = {"ark-name": ark_name, "board": board, "words": words,
         # The ship and the aircraft point up the page here, and are turned to their headings in the menu.
         "ark-mark": lambda: wax("mark-ark", [[(62, 20), (40, 62), (35, 130), (37, 216), (85, 217), (89, 130), (84, 62), (60, 18)], [(44, 78), (80, 60)], [(42, 104), (82, 80)], [(42, 132), (82, 106)], [(42, 160), (82, 132)], [(42, 188), (82, 160)], [(46, 210), (82, 186)]], 124, 240, 13, RED_WAX, 32),
         "jet": lambda: wax("mark-jet", [[(121, 18), (119, 90), (120, 214)], [(120, 88), (74, 118), (22, 148)], [(119, 90), (166, 116), (219, 150)], [(120, 196), (100, 208), (82, 220)], [(119, 197), (140, 207), (160, 221)], [(121, 60), (120, 160)]], 240, 240, 17, BLUE_WAX, 33),
         "ring": lambda: wax("mark-ring", [[(336 + (306 + 9 * math.sin(a * .7)) * math.copysign(abs(math.cos(a)) ** .62, math.cos(a)), 96 + (72 + 5 * math.sin(a * 1.3)) * math.copysign(abs(math.sin(a)) ** .72, math.sin(a))) for a in np.linspace(-2.2, 4.75, 90)]], 672, 192, 9, RED_WAX, 34),
         "cross": lambda: wax("mark-cross", [[(16, 20), (52, 58), (102, 104)], [(104, 12), (60, 58), (20, 108)]], 120, 120, 11, (.11, .2, .5), 35),
         "desk": desk, "folder": folder, "tab": tab, "sheet": lambda: paper("sheet", 6, (.90, .88, .80), 1200, 1000, .7, False), "memo": lambda: paper("memo", 8, (.89, .86, .77), 800, 440, .6, False),
         "moray": chart, "slip": slip, "clip": clip, "pencil": pencil}
for name in ONLY or PROPS: PROPS[name]()
