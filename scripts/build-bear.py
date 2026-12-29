"""Build the stand-in Tu-95RTs "Bear-D" as public/models/bear-d.glb.

Python 3 with the `bpy` package (or run inside Blender). Original geometry, not a conversion.
Span, length and height are the published Tu-95 figures; every other proportion is estimated by eye.
It exists so the aircraft can be recognised until a licensed model replaces it. See public/models/CREDITS.md.
Authored in glTF axes, metres: x starboard, y up, nose +z, ground origin under the main wheels.
"""
from math import cos, pi, radians, sin, tan
from pathlib import Path

import bpy

OUT = Path(__file__).resolve().parents[1] / "public/models/bear-d.glb"
SPAN, LENGTH, HEIGHT = 50.1, 46.2, 12.12
CENTRE = 4.6           # Fuselage centreline above the ground.
NOSE, TAIL = 23.6, 23.6 - LENGTH
SWEEP = tan(radians(35))
SEGMENTS = 24

bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, colour, metallic, roughness, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    s = m.node_tree.nodes["Principled BSDF"]
    s.inputs["Base Color"].default_value = (*colour, 1)
    s.inputs["Metallic"].default_value = metallic
    s.inputs["Roughness"].default_value = roughness
    s.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        m.surface_render_method = "BLENDED"
    return m


METAL = material("bear-metal", (.50, .52, .54), .35, .42)
PANEL = material("bear-panel", (.36, .38, .40), .35, .5)
RADOME = material("bear-radome", (.62, .62, .58), 0, .7)
GLASS = material("bear-glass", (.03, .045, .055), .1, .15)
DARK = material("bear-dark", (.035, .035, .04), 0, .7)
RED = material("bear-star", (.55, .02, .02), 0, .6)
DISC = material("bear-prop-disc", (.12, .12, .13), 0, .8, .10)


def mesh(name, points, faces, mat, smooth=True, origin=(0, 0, 0), parent=None):
    """Points in glTF axes; Blender's exporter turns (x, -z, y) back into them."""
    data = bpy.data.meshes.new(name)
    data.from_pydata([(x - origin[0], -(z - origin[2]), y - origin[1]) for x, y, z in points], [], faces)
    data.materials.append(mat)
    data.validate()
    data.update()
    ob = bpy.data.objects.new(name, data)
    ob.location = (origin[0], -origin[2], origin[1])
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    if smooth:
        bpy.ops.object.shade_smooth_by_angle(angle=radians(40))
    ob.select_set(False)
    return ob


def loft(name, rings, mat, **more):
    n = len(rings[0])
    faces = [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i)
             for r in range(len(rings) - 1) for i in range(n)]
    faces += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
    return mesh(name, [p for ring in rings for p in ring], faces, mat, **more)


def body(name, stations, mat, x=0.0):
    """Stations: z, centre height, half width, half height."""
    return loft(name, [[(x + w * cos(a), y + h * sin(a), z) for a in (2 * pi * i / SEGMENTS for i in range(SEGMENTS))]
                       for z, y, w, h in stations], mat)


def section(chord, thickness):
    """Closed outline from the leading edge: (distance aft, height)."""
    steps = [0, .02, .06, .15, .3, .5, .75, 1]
    half = [(s * chord, thickness * chord * 5 * (.2969 * s ** .5 - .126 * s - .3516 * s * s + .2843 * s ** 3 - .1015 * s ** 4)) for s in steps]
    return half + [(s, -h) for s, h in reversed(half[1:-1])]


def surface(name, stations, mat, side=1, upright=False):
    """Stations: distance out, height, leading edge z, chord, thickness ratio."""
    rings = []
    for out, y, z, chord, t in stations:
        rings.append([(h, y + out, z - aft) if upright else (side * out, y + h, z - aft) for aft, h in section(chord, t)])
    return loft(name, rings, mat)


# Fuselage: a long, slim tube of near-constant section.
R = 1.45
body("fuselage", [(NOSE - 1, CENTRE - .06, .9, .9), (NOSE - 1.6, CENTRE - .05, 1.15, 1.15),
                  (NOSE - 3.5, CENTRE, 1.38, 1.4), (NOSE - 6, CENTRE, R, R), (-8, CENTRE, R, R), (-14, CENTRE + .15, 1.25, 1.28),
                  (-19, CENTRE + .5, .85, .92), (TAIL + .6, CENTRE + .75, .5, .6), (TAIL, CENTRE + .8, .3, .35)], METAL)
body("nose-glazing", [(NOSE, CENTRE - .15, .2, .2), (NOSE - .45, CENTRE - .1, .76, .76), (NOSE - 1.1, CENTRE - .04, 1.03, 1.04)], GLASS)
body("chin-radome", [(NOSE - 1.2, CENTRE - 1.15, .1, .1), (NOSE - 1.8, CENTRE - 1.2, .65, .5), (NOSE - 3.2, CENTRE - 1.25, .85, .65),
                     (NOSE - 4.8, CENTRE - 1.2, .65, .5), (NOSE - 5.8, CENTRE - 1.1, .1, .1)], RADOME)
body("canopy", [(NOSE - 2.7, CENTRE + 1.05, .3, .1), (NOSE - 3.4, CENTRE + 1.2, .85, .6), (NOSE - 4.8, CENTRE + 1.2, .9, .68),
                (NOSE - 6.6, CENTRE + 1.2, .5, .35)], METAL)
body("windscreen", [(NOSE - 2.75, CENTRE + 1.2, .3, .08), (NOSE - 3.35, CENTRE + 1.33, .84, .42), (NOSE - 4.5, CENTRE + 1.34, .92, .46)], GLASS)
body("probe", [(NOSE + 2.4, CENTRE + .95, .05, .05), (NOSE + 2.3, CENTRE + .95, .1, .1), (NOSE - 2, CENTRE + .95, .12, .12)], PANEL)
# The large search radome under the centre fuselage is the maritime version's main recognition feature.
body("belly-radome", [(5.6, CENTRE - 1.3, .15, .1), (4.6, CENTRE - 1.4, 1.2, .8), (2.8, CENTRE - 1.45, 1.6, 1.25), (0, CENTRE - 1.45, 1.65, 1.35),
                      (-2.4, CENTRE - 1.4, 1.35, 1.0), (-4.2, CENTRE - 1.3, .15, .1)], RADOME)
body("tail-turret", [(TAIL + .7, CENTRE + .8, .5, .5), (TAIL - .1, CENTRE + .8, .42, .42), (TAIL - .15, CENTRE + .8, .1, .1)], GLASS)
for s in (-1, 1):
    body(f"blister-{s}", [(-15.2, CENTRE + .35, .1, .1), (-15.8, CENTRE + .35, .42, .42), (-16.6, CENTRE + .35, .42, .42), (-17.2, CENTRE + .35, .1, .1)], GLASS, x=s * 1.0)
    body(f"gun-{s}", [(TAIL + .1, CENTRE + .8, .05, .05), (TAIL - 1.0 + .95, CENTRE + .8, .05, .05)], DARK, x=s * .15)


def wing(out):
    """Leading edge z, chord and height of the wing at a distance from the centreline."""
    root, kink, tip = (0, 8.4), (8.5, 6.3), (SPAN / 2, 2.7)
    a, b = (root, kink) if out < kink[0] else (kink, tip)
    chord = a[1] + (b[1] - a[1]) * (out - a[0]) / (b[0] - a[0])
    quarter = 5.2 - out * SWEEP
    return quarter + chord / 4, chord, CENTRE + .35 - out * .035


ENGINES = {"inner": 6.15, "outer": 13.0}
for s in (-1, 1):
    side = "left" if s < 0 else "right"
    stations = []
    for out in (0, 8.5, 17, SPAN / 2 - .5, SPAN / 2):
        z, chord, y = wing(out)
        t = .13 if out < 9 else .11
        stations.append((out, y, z - (.6 if out == SPAN / 2 else 0), chord * (.6 if out == SPAN / 2 else 1), t))
    surface(f"wing-{side}", stations, METAL, s)
    for out in (11, 18.5):
        z, chord, y = wing(out)
        loft(f"fence-{side}-{out}", [[(s * out + dx, y - .1, z + .1), (s * out + dx, y + .75, z - .5), (s * out + dx, y + .7, z - chord * .7), (s * out + dx, y - .1, z - chord * .85)]
                                     for dx in (-.03, .03)], PANEL, smooth=False)
    for place, out in ENGINES.items():
        z, chord, y = wing(out)
        hub = z + 3.7
        aft = z - chord - (4.6 if place == "inner" else 1.0)
        y -= .25
        body(f"nacelle-{side}-{place}", [(hub - .35, y, .55, .55), (hub - .8, y, .78, .85), (hub - 2.4, y - .1, .85, 1.05), (z - 1, y - .2, .85, 1.1),
                                         *([(z - chord, y - .3, .85, 1.0), (aft + 1.5, y - .1, .5, .6)] if place == "inner" else [(z - chord * .7, y, .55, .55)]),
                                         (aft, y + .05, .06, .06)], METAL, x=s * out)
        body(f"intake-{side}-{place}", [(hub - .55, y - .78, .4, .24), (hub - .75, y - .8, .45, .28), (hub - 2.2, y - .85, .4, .25)], DARK, x=s * out)
        for row, offset, hand in (("front", 0.35, 1), ("rear", -.25, -1)):
            centre = (s * out, y, hub + offset)
            points, faces = [], []
            if row == "front":
                rings = ((.95, .03), (.7, .3), (.25, .48), (-.3, .52))
            else:
                rings = ((.3, .53), (-.3, .55))
            for dz, r in rings:
                points += [(centre[0] + r * cos(2 * pi * i / 16), y + r * sin(2 * pi * i / 16), centre[2] + dz) for i in range(16)]
            faces += [(r * 16 + i, r * 16 + (i + 1) % 16, r * 16 + 16 + (i + 1) % 16, r * 16 + 16 + i) for r in range(len(rings) - 1) for i in range(16)]
            faces += [tuple(range(16)), tuple(range(len(points) - 16, len(points)))]
            for blade in range(4):
                a = blade * pi / 2
                start = len(points)
                for r, chord_b, twist in ((.45, .3, 1.0), (1.4, .5, .8), (2.3, .48, .6), (2.8, .3, .5)):
                    for u, v in ((-.5, -.03), (.5, -.03), (.5, .03), (-.5, .03)):
                        across, deep = u * chord_b * cos(twist) - v * sin(twist), hand * (u * chord_b * sin(twist)) + v * cos(twist)
                        points.append((centre[0] + r * cos(a) - across * sin(a), y + r * sin(a) + across * cos(a), centre[2] + deep))
                faces += [(start + k * 4 + i, start + k * 4 + (i + 1) % 4, start + k * 4 + 4 + (i + 1) % 4, start + k * 4 + 4 + i) for k in range(3) for i in range(4)]
                faces += [(start + 3, start + 2, start + 1, start), (start + 12, start + 13, start + 14, start + 15)]
            prop = mesh(f"prop_{row}_{side}_{place}", points, faces, DARK, smooth=False, origin=centre)
        rim = [(s * out + 2.8 * cos(2 * pi * i / 32), y + 2.8 * sin(2 * pi * i / 32), hub) for i in range(32)]
        mesh(f"disc-{side}-{place}", rim, [tuple(range(32))], DISC, smooth=False)

    # Tailplane, with the streamlined tip pods carried by the maritime version.
    tail_y = CENTRE + 1.0
    surface(f"tailplane-{side}", [(0, tail_y, -14.3, 4.2, .1), (7.4, tail_y, -14.3 - 7.4 * .75, 2.0, .1)], METAL, s)
    body(f"tip-pod-{side}", [(-18.7, tail_y, .05, .05), (-19.4, tail_y, .27, .27), (-21.4, tail_y, .27, .27), (-22.5, tail_y, .05, .05)], RADOME, x=s * 7.4)

fin_height = HEIGHT - CENTRE - .9
surface("fin", [(0, CENTRE + .9, -12.0, 7.4, .1), (fin_height, CENTRE + .9, -12.0 - fin_height * .9, 2.9, .09)], METAL, upright=True)
surface("fin-fillet", [(0, CENTRE + 1.15, -8.0, 6, .05), (1.1, CENTRE + 1.15, -12.6, 2, .05)], METAL, upright=True)


def star(name, centre, size, across, along, lift):
    """Flat five-pointed star facing `lift`, set just clear of the skin."""
    points = []
    for i in range(10):
        r, a = size * (1 if i % 2 == 0 else .382), pi * i / 5
        points.append(tuple(centre[k] + r * sin(a) * across[k] + r * cos(a) * along[k] + lift[k] for k in range(3)))
    points += [tuple(p[k] + lift[k] * .05 for k in range(3)) for p in points]
    mesh(name, points, [tuple(range(10)), tuple(range(10, 20)), *[(i, (i + 1) % 10, 10 + (i + 1) % 10, 10 + i) for i in range(10)]], RED, smooth=False)


for s in (-1, 1):
    z, chord, y = wing(20)
    star(f"star-top-{s}", (s * 20, y, z - chord * .42), 1.0, (1, 0, 0), (0, 0, 1), (0, .27, 0))
    star(f"star-under-{s}", (s * 20, y, z - chord * .42), 1.0, (1, 0, 0), (0, 0, 1), (0, -.27, 0))
    star(f"star-fin-{s}", (0, CENTRE + 3.6, -17.3), .85, (0, 0, 1), (0, 1, 0), (s * .3, 0, 0))

# One mesh per material keeps draw calls down; propellers stay separate so they can turn.
for mat in bpy.data.materials:
    group = [o for o in bpy.data.objects if o.type == "MESH" and o.data.materials[0] == mat and not o.name.startswith("prop_")]
    if not group:
        continue
    bpy.ops.object.select_all(action="DESELECT")
    for o in group:
        o.select_set(True)
    bpy.context.view_layer.objects.active = group[0]
    bpy.ops.object.join()
    group[0].name = mat.name
    bpy.ops.object.transform_apply(location=True)

points = [o.matrix_world @ v.co for o in bpy.data.objects for v in o.data.vertices if not o.name.startswith(("prop_", "bear-panel"))]
print("span %.2f length %.2f top %.2f bottom %.2f" % (max(p.x for p in points) - min(p.x for p in points), max(p.y for p in points) - min(p.y for p in points),
                                                    max(p.z for p in points), min(p.z for p in points)))
print("triangles", sum(len(p.vertices) - 2 for o in bpy.data.objects for p in o.data.polygons))
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_apply=True, export_animations=False, export_texcoords=False)
print(OUT, OUT.stat().st_size)
