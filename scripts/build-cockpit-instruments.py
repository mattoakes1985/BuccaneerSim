"""Rebuild the pilot's sight and lower instrument panel.

Run with Blender 4.5:
  blender -b -t 2 --factory-startup --python-exit-code 1 --python scripts/build-cockpit-instruments.py

The supplied oblique, top gauge and panorama photos guide shapes and proportions.
Dimensions are fitted to the simulator's model frame. All mesh and surface data
are original; the reference photos are not sampled into the asset.
"""
from math import atan2, copysign, cos, pi, sin
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector, noise


bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
GROUPS = {"reference-sight": [], "reference-panel": []}
EYE_X = -.033


def finish(name, rgb, roughness, metal=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    return mat


rubber = finish("sight-brow-rubber", (.024, .027, .027), .86)
casting = finish("sight-black-casting", (.025, .029, .030), .57, .16)
bracket = finish("sight-dark-oxide", (.060, .066, .063), .51, .40)
steel = finish("cockpit-worked-steel", (.21, .204, .175), .40, .62)
seal = finish("instrument-seals", (.010, .012, .011), .81)
optics = finish("projector-lens", (.025, .078, .073), .17, .28)
lacquer = finish("panel-blue-grey", (.162, .182, .195), .72, .06)
engine = finish("panel-engine-paint", (.056, .066, .064), .76, .07)
amber = finish("instrument-amber-indicators", (.37, .154, .024), .29)


def grain(mat, frequency, strength):
    """Create a small tangent-space normal map from an original surface height field."""
    size = 128
    heights = []
    for y in range(size):
        for x in range(size):
            p = Vector((x / frequency, y / frequency, .7))
            heights.append(.66 * noise.noise(p) + .34 * noise.noise(p * 2.6))
    pixels = []
    for y in range(size):
        for x in range(size):
            dx = heights[y * size + (x - 1) % size] - heights[y * size + (x + 1) % size]
            dy = heights[((y - 1) % size) * size + x] - heights[((y + 1) % size) * size + x]
            normal = Vector((dx * strength, dy * strength, 1)).normalized()
            pixels.extend([*(.5 + v * .5 for v in normal), 1])
    image = bpy.data.images.new(f"{mat.name}-grain", width=size, height=size, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(pixels)
    image.pack()
    nodes = mat.node_tree.nodes
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    bump = nodes.new("ShaderNodeNormalMap")
    mat.node_tree.links.new(texture.outputs["Color"], bump.inputs["Color"])
    mat.node_tree.links.new(bump.outputs["Normal"], nodes.get("Principled BSDF").inputs["Normal"])


grain(rubber, 5.7, .72)
grain(lacquer, 7.8, .34)
grain(engine, 7.8, .46)


def point(xyz):
    x, y, z = xyz
    return x, -z, y


def mesh(label, vertices, faces, mat, group):
    data = bpy.data.meshes.new(label)
    data.from_pydata([point(vertex) for vertex in vertices], [], faces)
    data.update()
    editable = bmesh.new()
    editable.from_mesh(data)
    bmesh.ops.recalc_face_normals(editable, faces=list(editable.faces))
    editable.to_mesh(data)
    editable.free()
    obj = bpy.data.objects.new(label, data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    GROUPS[group].append(obj)
    return obj


def extrusion(label, outline, back, front, mat, group, bevel=.001):
    n = len(outline)
    sides = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    obj = mesh(label, [(x, y, z) for z in (back, front) for x, y in outline],
               [tuple(reversed(range(n))), tuple(range(n, 2 * n)), *sides], mat, group)
    if bevel:
        edge = obj.modifiers.new("Worked edges", "BEVEL")
        edge.width, edge.segments = bevel, 3
        normal = obj.modifiers.new("Panel normals", "WEIGHTED_NORMAL")
        normal.keep_sharp = True
    return obj


def rectangle(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def rod(label, a, b, radius, mat, group, segments=20):
    delta = Vector(point(b)) - Vector(point(a))
    centre = (Vector(point(a)) + Vector(point(b))) / 2
    bpy.ops.mesh.primitive_cylinder_add(vertices=segments, radius=radius, depth=delta.length, location=centre)
    obj = bpy.context.object
    obj.name = label
    obj.rotation_euler = delta.to_track_quat("Z", "Y").to_euler()
    obj.data.materials.append(mat)
    for face in obj.data.polygons:
        face.use_smooth = len(face.vertices) == 4
    GROUPS[group].append(obj)


def fastener(x, y, z, radius, group, angle=0):
    rod("Slotted fastener", (x, y, z), (x, y, z + .002), radius, steel, group, 16)
    d = radius * .80
    u = (cos(angle) * d, sin(angle) * d)
    v = (-sin(angle) * .00055, cos(angle) * .00055)
    outline = [(x + a * u[0] + b * v[0], y + a * u[1] + b * v[1])
               for a, b in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
    extrusion("Recess in fastener head", outline, z + .0021, z + .0024, seal, group, 0)


def sight():
    group = "reference-sight"
    cx = EYE_X
    # The padded horizontal brow sits above the sloped black casting.
    # Its plan tapers at the ends where it meets the hinge cheek plates.
    sections = [(-.073, .009, .019), (-.069, .016, .028), (-.061, .021, .035),
                (-.045, .023, .037), (.044, .023, .037), (.063, .021, .034),
                (.071, .015, .026), (.074, .008, .015)]
    n = 24
    def rounded_section(value):
        return copysign(abs(value) ** .69, value)

    vertices = [(cx + x, 1.009 + .89 * h * rounded_section(sin(a * 2 * pi / n)),
                 -5.727 + depth * rounded_section(cos(a * 2 * pi / n)))
                for x, h, depth in sections for a in range(n)]
    sides = [(i*n+j, (i+1)*n+j, (i+1)*n+(j+1)%n, i*n+(j+1)%n)
             for i in range(len(sections)-1) for j in range(n)]
    pad = mesh("Rounded padded brow", vertices,
               [tuple(range(n)), *sides, tuple(reversed(range(len(vertices)-n, len(vertices))))],
               rubber, group)
    for face in pad.data.polygons:
        face.use_smooth = len(face.vertices) == 4
    # A matte wedge and a lip over the face, visible under the eyebrow in the oblique photo.
    extrusion("Projector body", [(cx-.047,.923),(cx+.047,.923),(cx+.060,.992),(cx-.060,.992)],
              -5.812, -5.723, casting, group, .007)
    extrusion("Recessed projector cover", [(cx-.037,.929),(cx+.038,.929),(cx+.050,.976),
                                            (cx+.043,.984),(cx-.046,.984),(cx-.051,.974)],
              -5.730, -5.714, casting, group, .004)
    for dx, y, r in [(-.029,.958,.0032),(.029,.958,.0030),(-.019,.939,.0027),(.020,.939,.0027)]:
        fastener(cx + dx, y, -5.714, r, group, dx * 32)
    # The optics face up through a circular well behind the padded brow.
    for r, y, top, material in [(.049,.986,1.000,casting),(.043,1.000,1.003,bracket),(.037,1.003,1.004,optics)]:
        rod("Projector optical well", (cx,y,-5.798), (cx,top,-5.798), r, material, group, 48)
    for side in (-1, 1):
        x = cx + side * .065
        extrusion("Shroud mounting foot", rectangle(x-.011,x+.011,.954,.963), -5.822,-5.723,
                  bracket, group, .002)
        # The short lower cheek and long pane support are distinct metal pieces.
        extrusion("Sight hinge cheek", [(x-.007,.958),(x+.007,.961),(x+.007,1.031),
                                        (x+.003,1.041),(x-.006,1.039)], -5.801,-5.786,
                  bracket, group, .0018)
        rod("Glass side stay", (x,1.023,-5.798), (x,1.117,-5.763), .0034, bracket, group, 12)
        rod("Pivot with washer", (x-.009,1.032,-5.797), (x+.009,1.032,-5.797),
            .0073, bracket, group)
        rod("Pivot pin", (x-.010,1.032,-5.797), (x+.010,1.032,-5.797), .0040, steel, group)
        fastener(x, .97, -5.785, .0035, group, side * .5)
    # Side mounted adjustment knob, tucked below the brow.
    rod("Projector adjuster shaft", (cx-.059,.956,-5.741),(cx-.081,.956,-5.741), .004,
        steel, group)
    rod("Projector adjuster", (cx-.072,.956,-5.741),(cx-.084,.956,-5.741), .008,
        casting, group, 16)


def panels():
    group = "reference-panel"
    # Spring-metal panel joints, separate cut corners, and a darker engine panel.
    plates = [
        ([(-.254,.660),(-.175,.660),(-.175,.801),(-.251,.801),(-.254,.787)], lacquer),
        ([(-.170,.661),(-.019,.661),(-.019,.795),(-.166,.795),(-.170,.786)], lacquer),
        ([(-.015,.664),(.120,.664),(.127,.673),(.127,.792),(-.015,.792)], lacquer),
        ([(.141,.650),(.259,.650),(.264,.659),(.264,.886),(.237,.890),(.144,.866)], engine),
    ]
    for outline, mat in plates:
        extrusion("Instrument mounting sheet", outline, -5.833, -5.820, mat, group, .0017)
    screws = [(-.246,.669),(-.246,.792),(-.183,.792),(-.161,.670),(-.026,.669),
              (-.160,.786),(-.027,.786),(-.007,.672),(.113,.675),(.117,.782),
              (.149,.659),(.253,.659),(.251,.880),(.152,.854)]
    for i, (x, y) in enumerate(screws):
        fastener(x, y, -5.819, .0038 if i % 3 == 0 else .0030, group, i * .73)
    # Latch above the horizon and two small amber indications beside the heading plate.
    for x0, x1, y0, y1 in [(-.113,-.072,.778,.788),(.089,.110,.770,.780),(.108,.116,.746,.762)]:
        extrusion("Inset indicator frame", rectangle(x0,x1,y0,y1), -5.821,-5.815, seal, group)
    extrusion("Attitude latch", rectangle(-.106,-.079,.780,.785), -5.815,-5.811, steel, group)
    extrusion("Heading warning lens", rectangle(.093,.106,.773,.777), -5.815,-5.814, amber, group, .0006)
    extrusion("Heading flag window", rectangle(.110,.114,.750,.758), -5.815,-5.814, amber, group, .0005)
    for x, y in [(-.033,.755),(.006,.746)]:
        rod("Panel index knob", (x,y,-5.821),(x,y,-5.807), .0053, casting, group, 14)
    # The panel under the projector includes a textured service knob and two small sockets.
    for x, y, radius in [(-.056,.882,.008),(-.022,.883,.0047),(.002,.883,.0063)]:
        rod("Socket shoulder", (x,y,-5.834),(x,y,-5.820), radius, bracket, group, 16)
        rod("Socket insert", (x,y,-5.820),(x,y,-5.816), radius * .67, seal, group, 12)
    # Engine adjusters break up the repeated circular faces and pick up light at their tips.
    for i, (x, y) in enumerate([(.197,.810),(.215,.777),(.195,.765),(.218,.719),(.198,.707),(.216,.665)]):
        rod("Engine adjuster base", (x,y,-5.821),(x,y,-5.809), .0045, bracket, group, 14)
        rod("Engine adjuster cap", (x,y,-5.810),(x,y,-5.806), .0036, steel if i % 2 == 0 else casting, group, 12)


sight()
panels()
for name, objects in GROUPS.items():
    # Join into one node per finish to keep the sight and panels inexpensive to draw.
    finishes = sorted({obj.data.materials[0] for obj in objects}, key=lambda mat: mat.name)
    batches = {mat: [obj for obj in objects if obj.data.materials[0] == mat] for mat in finishes}
    for material, same_finish in batches.items():
        bpy.ops.object.select_all(action="DESELECT")
        for obj in same_finish:
            bpy.context.view_layer.objects.active = obj
            for modifier in list(obj.modifiers):
                bpy.ops.object.modifier_apply(modifier=modifier.name)
            obj.select_set(True)
        bpy.context.view_layer.objects.active = same_finish[0]
        bpy.ops.object.join()
        obj = bpy.context.object
        obj.name = f"{name}-{material.name}"
        if material in (rubber, lacquer, engine):
            uv = obj.data.uv_layers.new(name="Surface")
            for polygon in obj.data.polygons:
                for loop_index in polygon.loop_indices:
                    vertex = obj.data.vertices[obj.data.loops[loop_index].vertex_index]
                    p = obj.matrix_world @ vertex.co
                    if material == rubber:
                        u = (p.x - EYE_X) * 7 + .5
                        # Wrap around the brow. Keep the UV seam on its hidden underside.
                        v = (atan2(p.y - 5.727, p.z - 1.009) + pi) / (2 * pi)
                    else:
                        u, v = p.x * 8, p.z * 8
                    uv.data[loop_index].uv = (u, v)
            obj.data.uv_layers.active = uv
        # Subtle colour variation stays local to the part and does not tile across the panel.
        color = obj.data.color_attributes.new(name="Wear", type="FLOAT_COLOR", domain="POINT")
        for vertex, entry in zip(obj.data.vertices, color.data):
            p = obj.matrix_world @ vertex.co
            shade = .91 + .055 * sin(p.x * 229 + p.z * 113) * sin(p.y * 95 - p.z * 37)
            entry.color = (shade, shade, shade * .995, 1)
        obj.data.color_attributes.active_color = color

output = Path(__file__).resolve().parents[1] / "public/cockpit/pilot-instruments.glb"
bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", export_vertex_color="ACTIVE")
