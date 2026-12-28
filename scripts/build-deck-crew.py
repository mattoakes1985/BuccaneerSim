"""Remove the mechanic's tool and reduce the CC0 skinned model for the flight deck."""
import sys
from pathlib import Path

import bmesh
import bpy


def build(source, output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    mesh = bpy.data.objects["Body"]
    bpy.context.view_layer.objects.active = mesh

    edit = bmesh.new()
    edit.from_mesh(mesh.data)
    # The tool projects out of the right hand in the source rest pose.
    removed = []
    for vertex in edit.verts:
        point = mesh.matrix_world @ vertex.co
        if point.x < -0.253 and point.z < 1.04 and point.z > 0.77:
            removed.append(vertex)
        elif point.z > 1.704 or (point.z > 1.677 and point.y < -0.108):
            # The simulator supplies a flight-deck helmet in place of the cap.
            removed.append(vertex)
    assert removed, "Expected the source tool and cap geometry"
    bmesh.ops.delete(edit, geom=removed, context="VERTS")
    edit.to_mesh(mesh.data)
    edit.free()

    reduction = mesh.modifiers.new("Deck silhouette", "DECIMATE")
    reduction.ratio = 0.34
    bpy.ops.object.modifier_apply(modifier=reduction.name)
    bpy.ops.export_scene.gltf(
        filepath=str(output), export_format="GLB", export_animations=False,
        export_apply=True, export_yup=True,
    )


if __name__ == "__main__":
    source, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
    build(source, output)
