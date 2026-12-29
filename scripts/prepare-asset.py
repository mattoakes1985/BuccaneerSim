"""Run with Blender 4.x: blender -b -t 2 --python-exit-code 1 -P scripts/prepare-asset.py -- INPUT OUTPUT --scale 1"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--scale", type=float, required=True, help="Explicit source-to-metre multiplier")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
source, output = args.source.resolve(), args.output.resolve()
if not source.is_file() or source == output or output.suffix.lower() != ".glb":
    parser.error("Use an existing source and distinct GLB output")
if not math.isfinite(args.scale) or args.scale <= 0:
    parser.error("Scale must be positive and finite")
if output.exists() or output.with_suffix(".json").exists():
    parser.error("Output already exists")
if "public" in output.parts:
    parser.error("Prepare assets outside public; release approval is separate")
bpy.ops.wm.read_factory_settings(use_empty=True)
ext = source.suffix.lower()
if ext in (".glb", ".gltf"):
    bpy.ops.import_scene.gltf(filepath=str(source))
elif ext == ".fbx":
    bpy.ops.import_scene.fbx(filepath=str(source))
elif ext == ".obj":
    bpy.ops.wm.obj_import(filepath=str(source))
else:
    parser.error("Supported sources: GLB, glTF, FBX, OBJ")
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1
for obj in list(scene.objects):
    if obj.parent is None:
        obj.location *= args.scale
        obj.scale *= args.scale
bpy.context.view_layer.update()
depsgraph = bpy.context.evaluated_depsgraph_get()
points = []
triangles = 0
for obj in scene.objects:
    if obj.type != "MESH":
        continue
    evaluated = obj.evaluated_get(depsgraph)
    mesh = evaluated.to_mesh()
    try:
        mesh.calc_loop_triangles()
        triangles += len(mesh.loop_triangles)
        points.extend(evaluated.matrix_world @ Vector(v) for v in evaluated.bound_box)
    finally:
        evaluated.to_mesh_clear()
if not points or triangles == 0:
    raise RuntimeError("No mesh geometry")
dimensions = [max(p[i] for p in points) - min(p[i] for p in points) for i in range(3)]
if not all(math.isfinite(v) and v > 0 for v in dimensions):
    raise RuntimeError("Invalid geometry dimensions")
textures = [{"name": im.name, "size": list(im.size), "missing": not im.has_data and not im.packed_file and not Path(bpy.path.abspath(im.filepath)).is_file()} for im in bpy.data.images if im.source == "FILE"]
if any(t["missing"] for t in textures):
    raise RuntimeError("Missing source textures: " + str(textures))
output.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB")
report = {"source": source.name, "triangles": triangles, "bytes": output.stat().st_size,
          "dimensionsMetres": dimensions, "coordinateOrder": "Blender XYZ (Z up)",
          "textures": textures, "inspected": False, "scaleMultiplier": args.scale}
output.with_suffix(".json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report))
