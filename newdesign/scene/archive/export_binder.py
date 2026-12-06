"""Run in background Blender with record-binder.blend open."""
from collections import defaultdict
from pathlib import Path
import sys

import bpy


if not bpy.app.background:
    raise RuntimeError("Run this exporter using Blender's --background option.")

scene = bpy.context.scene
scene.frame_set(1)
root = scene.objects["ArchiveBinder"]
members = [root, *root.children_recursive]
destination = Path(bpy.data.filepath).resolve().parents[2] / "public/archive/binder.glb"
if "--" in sys.argv:
    destination = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
destination.parent.mkdir(parents=True, exist_ok=True)

# Share a draw mesh per moving joint, leaving both hinges and label sockets intact.
groups = defaultdict(list)
for part in members:
    if part.type == "MESH":
        groups[part.parent.name].append(part)
for parent, parts in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    bpy.context.view_layer.objects.active.name = parent + " geometry"

bpy.ops.object.select_all(action="DESELECT")
for part in [root, *root.children_recursive]:
    part.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=str(destination), export_format="GLB", use_selection=True,
    export_yup=True, export_animations=False, export_cameras=False, export_lights=False,
)
