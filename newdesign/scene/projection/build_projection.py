"""Render the Lighter projection room with Blender: blender -b -t 8 -P scene/projection/build_projection.py."""
import json
import sys
from math import asin, atan2, cos, hypot, pi, sin, degrees
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
from furnishings import furnish
FRAME = (1440, 900)
CAMERA = (5.2, -11.0, 4.1)
LOOK = (0.0, 3.2, 3.18)
LENS = 38
WALL = 4.8
SCREEN_WIDTH = 11.0
SCREEN_HEIGHT = 3.4
SCREEN_BOTTOM = 3.4
SPREAD = 3.25
FAN_HEIGHT = .65
CAST = {
    "blue": ((-4.5, 1.1, 1.18), 2.52, None),
    "green": ((2.96, .70, 1.50), 1.17, "55E9A2"),
    "red": ((4.19, .92, 1.56), 1.16, "FF656F"),
}
TIMING = {"lift": 620, "firstPreview": 190, "step": 370, "fade": 300}
C = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.name = "Lighter · Projection room"
audience = bpy.data.collections.new("Team audience")
scene.collection.children.link(audience)
def srgb(hex_color):
    channels = [int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(channel / 12.92 if channel <= .04045 else ((channel + .055) / 1.055) ** 2.4 for channel in channels)


def material(name, color, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    c = (*srgb(color), 1)
    node = mat.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = c
    node.inputs["Roughness"].default_value = .42
    node.inputs["Emission Color"].default_value = c
    node.inputs["Emission Strength"].default_value = emission
    return mat


def emissive(name, color):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    node = nodes.new("ShaderNodeEmission")
    node.inputs["Color"].default_value = (*srgb(color), 1)
    mat.node_tree.links.new(node.outputs[0], nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    return mat, node


def mesh(name, verts, faces, mat, uvs=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    data.materials.append(mat)
    if uvs:
        uv = data.uv_layers.new()
        for loop in data.loops:
            uv.data[loop.index].uv = uvs[loop.vertex_index]
    return obj


def empty(name, position):
    obj = bpy.data.objects.new(name, None)
    scene.collection.objects.link(obj)
    obj.location = position
    obj.empty_display_size = .09
    return obj


def light(name, where, target, watts, color, size, kind="AREA"):
    data = bpy.data.lights.new(name, kind)
    data.energy = watts
    data.color = srgb(color)
    if kind == "AREA":
        data.shape = "DISK"
        data.size = size
    else:
        data.shadow_soft_size = size
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = where
    if target is not None:
        obj.rotation_euler = (target - where).to_track_quat("-Z", "Y").to_euler()
    return obj


def wall_point(x, z, depth=WALL):
    return Vector((x, depth, z))


left, right = -.1 - SCREEN_WIDTH / 2, -.1 + SCREEN_WIDTH / 2
top = SCREEN_BOTTOM + SCREEN_HEIGHT
corners = [wall_point(left, top), wall_point(right, top),
           wall_point(right, SCREEN_BOTTOM), wall_point(left, SCREEN_BOTTOM)]
target = (corners[0] + corners[2]) / 2
empty("Wall projection center", target)
for name, position in zip(("Top left", "Top right", "Bottom right", "Bottom left"), corners):
    empty("Wall projection · " + name, position)

before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(ROOT / "public/intro/lighter.glb"))
imported = set(bpy.data.objects) - before
source = next(obj for obj in imported if obj.name == "Robot")

def copy_robot(original, parent, collection, prefix, tint, materials):
    obj = original.copy()
    obj.animation_data_clear()
    obj.name = prefix + " · " + original.name
    collection.objects.link(obj)
    obj.parent = parent
    obj.matrix_parent_inverse = Matrix.Identity(4)
    if tint and obj.type == "MESH":
        for slot in obj.material_slots:
            mat = slot.material
            eye = mat and mat.name == "Blue phosphor"
            ring = original.name.startswith(("Side joint", "Side inset"))
            if eye or ring:
                key = (mat.name, original.name.startswith("Side joint"))
                if key not in materials:
                    accent = mat.copy()
                    accent.name = prefix + " " + mat.name
                    shader = accent.node_tree.nodes.get("Principled BSDF")
                    factor = .85 if eye else .16 if key[1] else .48
                    tint_linear = srgb(tint)
                    shader.inputs["Base Color"].default_value = (*(factor * v for v in tint_linear), 1)
                    if eye:
                        shader.inputs["Emission Color"].default_value = (*tint_linear, 1)
                    materials[key] = accent
                slot.link = "OBJECT"
                slot.material = materials[key]
    eyes = [obj] if original.name.startswith("Green eye") else []
    for child in original.children:
        _, descendants = copy_robot(child, obj, collection, prefix, tint, materials)
        eyes.extend(descendants)
    return obj, eyes


def audience_prop(obj):
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    audience.objects.link(obj)


def popcorn(center):
    paper = material("Popcorn paper", "FDF0DA")
    stripe = material("Popcorn stripe", "E95D68")
    kernel = material("Popcorn", "FFDA89")
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=.064, radius2=.089,
        depth=.16, location=center)
    cup = bpy.context.object
    cup.name = "Striped popcorn carton"
    audience_prop(cup)
    cup.data.materials.append(paper)
    cup.data.materials.append(stripe)
    for face in cup.data.polygons:
        if len(face.vertices) == 4:
            angle = atan2(face.center.y, face.center.x)
            face.material_index = int((angle + pi) * 4 / pi) % 2
    for index in range(5):
        angle = index * 2.4
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.027,
            location=center + Vector((cos(angle) * .054, sin(angle) * .054, .095 + index % 3 * .011)))
        puff = bpy.context.object
        puff.name = "Popcorn kernel"
        puff.scale.z = 1.18
        audience_prop(puff)
        puff.data.materials.append(kernel)
    return cup, puff


def orientation(yaw, pitch):
    return (C @ Matrix.Rotation(yaw, 3, "Y") @ Matrix.Rotation(pitch, 3, "X") @ C.inverted()).to_euler()


poses = {}
snacks = {}
for name, (center, size, tint) in CAST.items():
    title = name.capitalize()
    root, emitters = copy_robot(source, None, audience if tint else scene.collection, title, tint, {})
    root.rotation_mode = "XYZ"
    root.rotation_euler = (0, 0, 0)
    root.location = center
    root.scale = (size / 1.92,) * 3
    bpy.context.view_layer.update()
    local_eye = root.matrix_world.inverted() @ (sum((eye.matrix_world.translation for eye in emitters), Vector()) / len(emitters))
    delta = C.inverted() @ (target - root.location)
    yaw = atan2(delta.x, delta.z)
    pitch = asin(local_eye.z * root.scale.z / delta.length) - atan2(delta.y, hypot(delta.x, delta.z))
    root.rotation_euler = orientation(yaw, pitch)
    bpy.context.view_layer.update()
    poses[name] = (root, yaw, pitch)
    if tint:
        cup, kernel = popcorn(Vector(center) + Vector((-.51, -.26, -.26)))
        near_eye = min(emitters, key=lambda eye: (eye.matrix_world.translation-Vector(CAMERA)).length)
        tossed = kernel.copy()
        tossed.name = title + " viewer · popcorn toss"
        tossed.scale *= 1.55
        audience.objects.link(tossed)
        snacks[name] = (cup, near_eye, tossed)
    else:
        projector = root
        projector_eyes = emitters
        emitters.sort(key=lambda node: (root.matrix_world.inverted() @ node.matrix_world.translation).x)
        emit = [eye.matrix_world.translation.copy() for eye in emitters]
        for index, eye in enumerate(projector_eyes):
            marker = empty("Projector emitter " + str(index+1), Vector())
            marker.parent = eye

for obj in imported:
    bpy.data.objects.remove(obj, do_unlink=True)

wall = material("Cool-white plaster", "ECF3F8")
floor = material("Satin cool-white floor", "DCE7EF")
mesh("Back wall", [(-40,WALL,0),(40,WALL,0),(40,WALL,30),(-40,WALL,30)], [(0,1,2,3)], wall)
mesh("Floor", [(-40,-30,0),(40,-30,0),(40,WALL,0),(-40,WALL,0)], [(0,1,2,3)], floor)

furnish(scene, [CAST[n][0] for n in ("green","red")], (left,right,SCREEN_BOTTOM,top,WALL), target, material, ROOT / "public/projection/screening-room.glb")

plate, plate_emission = emissive("Projection preview reference", "FFFFFF")
plate_emission.inputs["Strength"].default_value = 2.5
tex = plate.node_tree.nodes.new("ShaderNodeTexImage")
tex.image = bpy.data.images.load(str(HERE / "screen-reference.png"))
tex.image.pack()
plate_nodes, plate_links = plate.node_tree.nodes, plate.node_tree.links
projection_uv = plate_nodes.new("ShaderNodeTexCoord")
components = plate_nodes.new("ShaderNodeSeparateXYZ")
plate_links.new(projection_uv.outputs["UV"], components.inputs[0])
content_edge = plate_nodes.new("ShaderNodeMath")
content_edge.operation = "LESS_THAN"
plate_links.new(components.outputs["X"], content_edge.inputs[0])
header_edge = plate_nodes.new("ShaderNodeMath")
header_edge.operation = "GREATER_THAN"
header_edge.inputs[1].default_value = .77
plate_links.new(components.outputs["Y"], header_edge.inputs[0])
selection = plate_nodes.new("ShaderNodeMath")
selection.operation = "MAXIMUM"
plate_links.new(header_edge.outputs[0], selection.inputs[0])
plate_links.new(content_edge.outputs[0], selection.inputs[1])
preview_mix = plate_nodes.new("ShaderNodeMixRGB")
preview_mix.inputs[1].default_value = (*srgb("F7FBFE"), 1)
plate_links.new(selection.outputs[0], preview_mix.inputs[0])
plate_links.new(tex.outputs["Color"], preview_mix.inputs[2])
plate_links.new(preview_mix.outputs[0], plate_emission.inputs["Color"])
# Feather the edge of the projected footprint back into the real plaster.
edge_factors = []
for channel in ("X", "Y"):
    inverse = plate_nodes.new("ShaderNodeMath")
    inverse.operation = "SUBTRACT"
    inverse.inputs[0].default_value = 1
    plate_links.new(components.outputs[channel], inverse.inputs[1])
    product = plate_nodes.new("ShaderNodeMath")
    product.operation = "MULTIPLY"
    plate_links.new(components.outputs[channel], product.inputs[0])
    plate_links.new(inverse.outputs[0], product.inputs[1])
    edge_factors.append(product.outputs[0])
edge_distance = plate_nodes.new("ShaderNodeMath")
edge_distance.operation = "MULTIPLY"
for index, output in enumerate(edge_factors):
    plate_links.new(output, edge_distance.inputs[index])
edge_feather = plate_nodes.new("ShaderNodeMapRange")
edge_feather.inputs["From Max"].default_value = .006
plate_links.new(edge_distance.outputs[0], edge_feather.inputs["Value"])
plate_blend = plate_nodes.new("ShaderNodeMixShader")
plate_links.new(edge_feather.outputs[0], plate_blend.inputs[0])
plate_links.new(plate_nodes.new("ShaderNodeBsdfTransparent").outputs[0], plate_blend.inputs[1])
plate_links.new(plate_emission.outputs[0], plate_blend.inputs[2])
plate_links.new(plate_blend.outputs[0], next(node for node in plate_nodes if node.type == "OUTPUT_MATERIAL").inputs["Surface"])
projection = mesh("Projection on plaster", [p + Vector((0,-.012,0)) for p in corners], [(0,1,2,3)], plate,
                  [(0,1),(1,1),(1,0),(0,0)])

beam = bpy.data.materials.new("Projection · feathered cyan")
beam.use_nodes = True
n, link = beam.node_tree.nodes, beam.node_tree.links
n.clear()
uv = n.new("ShaderNodeTexCoord")
sep = n.new("ShaderNodeSeparateXYZ")
link.new(uv.outputs["UV"], sep.inputs[0])
mid = n.new("ShaderNodeMath")
mid.operation = "PINGPONG"
link.new(sep.outputs[0], mid.inputs[0])
mid.inputs[1].default_value = .5
fade = n.new("ShaderNodeMapRange")
fade.clamp = True
fade.inputs["From Min"].default_value = .03
fade.inputs["From Max"].default_value = .34
fade.inputs["To Max"].default_value = .74
link.new(mid.outputs[0], fade.inputs["Value"])
travel = n.new("ShaderNodeMapRange")
travel.clamp = True
travel.inputs["From Min"].default_value = .57
travel.inputs["From Max"].default_value = 1
travel.inputs["To Min"].default_value = 1
travel.inputs["To Max"].default_value = .43
link.new(sep.outputs[1], travel.inputs["Value"])
mul = n.new("ShaderNodeMath")
mul.operation = "MULTIPLY"
link.new(travel.outputs[0], mul.inputs[0])
link.new(fade.outputs[0], mul.inputs[1])
transparent = n.new("ShaderNodeBsdfTransparent")
blue = n.new("ShaderNodeEmission")
blue.inputs["Color"].default_value = (*srgb("14B6FA"), 1)
blue.inputs["Strength"].default_value = 2.15
mix = n.new("ShaderNodeMixShader")
beam_level = n.new("ShaderNodeMath")
beam_level.operation = "MULTIPLY"
link.new(mul.outputs[0], beam_level.inputs[0])
link.new(beam_level.outputs[0], mix.inputs[0])
link.new(transparent.outputs[0], mix.inputs[1])
link.new(blue.outputs[0], mix.inputs[2])
link.new(mix.outputs[0], n.new("ShaderNodeOutputMaterial").inputs["Surface"])
# Subdivide the taper: a single quad squeezes nearly the entire UV texture onto its
# triangle diagonal when its eye end projects to only a few pixels.
segments = 58
far = [target + Vector((sign*SPREAD, -.020, -sign*FAN_HEIGHT)) for sign in (-1,1)]
vertices, faces, uvs = [], [], []
for i in range(segments+1):
    t = (i / segments)**1.65
    for side in (0,1):
        vertices.append(emit[side].lerp(far[side], t))
        uvs.append((side,t))
    if i:
        j = 2 * i
        faces.append((j-2, j-1, j+1, j))
fan = mesh("Eye-to-screen projection fan", vertices, faces, beam, uvs)
fan.visible_shadow = False
for side, eye in enumerate(projector_eyes):
    group = fan.vertex_groups.new(name="Eye influence " + str(side))
    for i in range(segments):
        group.add([2*i + side], 1-(i/segments)**1.65, "REPLACE")
    hook = fan.modifiers.new("Follows " + eye.name, "HOOK")
    hook.object = eye
    hook.vertex_group = group.name
    hook.matrix_inverse = eye.matrix_world.inverted() @ fan.matrix_world

middle = (emit[0] + emit[1]) / 2
visor_bounce = light("Cyan reflection near the visor", middle + Vector((.26,-.22,.22)), None, 15, "62D7FF", .32)
wall_bounce = light("Wall projection bounce", target + Vector((0,-.41,0)), target, 16, "90E4FF", 2.2)
world = bpy.data.worlds.new("Cool white ambient")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (*srgb("E8F3FF"),1)
world.node_tree.nodes["Background"].inputs[1].default_value = .51
scene.world = world
light("Ceiling softbox", Vector((-2,-4,7)), Vector((0,0,0)), 1250, "F5FAFF", 6)
light("Wall softbox", Vector((4,-2,6)), Vector((0,4,2)), 1060, "E6F3FF", 5.5)
light("Visor strip", Vector((-4,-3,4)), middle, 260, "F1F8FF", 2.8)
light("Room fill", Vector((0,-8,5)), Vector((0,2,1.5)), 550, "F2F8FF", 6)
data = bpy.data.cameras.new("Room camera")
camera = bpy.data.objects.new("Room camera", data)
scene.collection.objects.link(camera)
camera.location = CAMERA
camera.rotation_euler = (Vector(LOOK) - camera.location).to_track_quat("-Z", "Y").to_euler()
data.lens = LENS
data.sensor_fit = "HORIZONTAL"
data.sensor_width = 36
scene.camera = camera
scene.render.engine = "CYCLES"
scene.cycles.samples = 20
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = FRAME
scene.render.resolution_percentage = 100
scene.render.fps = 30
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = .1


if "--proof" in sys.argv:
    beam_level.inputs[1].default_value = 1
    content_edge.inputs[1].default_value = 1
    for _, _, kernel in snacks.values():
        kernel.hide_render = True
    scene.render.resolution_percentage = 75
    scene.cycles.samples = 8
    scene.render.filepath = str(HERE / "team-still.png")
    bpy.ops.render.render(write_still=True)
    raise SystemExit(0)


def cue(ms):
    return 1 + round(ms * scene.render.fps / 1000)


def pose(name, ms, offset):
    actor, yaw, pitch = poses[name]
    actor.rotation_euler = orientation(yaw, pitch + offset)
    actor.keyframe_insert("rotation_euler", frame=cue(ms))


for name, delay, length in (("blue", 0, TIMING["lift"]), ("green",160,540), ("red",390,540)):
    pose(name, 0, .48)
    pose(name, delay, .48)
    pose(name, delay+120, .54)
    pose(name, delay+length, 0)

lift = TIMING["lift"]
reveals = [lift + TIMING["firstPreview"] + index * TIMING["step"] for index in range(3)]
settle = reveals[-1] + TIMING["fade"]
amplitude = beam_level.inputs[1]
for ms, value in ((0,0),(lift,0),(reveals[0],1),(settle,1),(settle+280,.49)):
    amplitude.default_value = value
    amplitude.keyframe_insert("default_value", frame=cue(ms))
for lamp in (visor_bounce, wall_bounce):
    energy = lamp.data.energy
    for ms, level in ((0,0),(lift,0),(reveals[0],1),(settle,1),(settle+280,.49)):
        lamp.data.energy = energy * level
        lamp.data.keyframe_insert("energy", frame=cue(ms))
for frame, visible in ((1, False), (cue(lift)-1, False), (cue(lift), True)):
    projection.hide_render = not visible
    projection.keyframe_insert("hide_render", frame=frame)
previous = 0
for ms, edge in zip(reveals, (.30, .56, 1)):
    content_edge.inputs[1].default_value = previous
    content_edge.inputs[1].keyframe_insert("default_value", frame=cue(ms)-1)
    content_edge.inputs[1].default_value = edge
    content_edge.inputs[1].keyframe_insert("default_value", frame=cue(ms))
    previous = edge

for name, offset in (("green",680),("red",1670)):
    cup, eye, kernel = snacks[name]
    at = lift + offset
    spring = cup.location + Vector((0, 0, .16))
    mouth = eye.matrix_world.translation.copy()
    for ms, point in ((at,spring),(at+245,(spring+mouth)/2 + Vector((-.22,0,.32))),(at+490,mouth)):
        kernel.location = point
        kernel.keyframe_insert("location", frame=cue(ms))
    for frame, visible in ((1, False), (cue(at)-1, False),(cue(at), True),(cue(at+490), False)):
        kernel.hide_render = not visible
        kernel.keyframe_insert("hide_render", frame=frame)
    for ms, tilt in ((at+360,0),(at+540,.23),(at+840,0)):
        pose(name, ms, tilt)
scene.frame_end = cue(lift + 2600)
scene.frame_set(scene.frame_end)

personal = scene.view_layers[0]
personal.name = "Personal"
personal.layer_collection.children[audience.name].exclude = True
scene.view_layers.new("Team")
bpy.context.view_layer.update()
uv = [world_to_camera_view(scene,camera,v) for v in corners]
layout = {
    "frame": {"width": FRAME[0], "height": FRAME[1]},
    "camera": {"position": CAMERA, "look": LOOK, "fov": degrees(data.angle_x), "matrix": [list(row) for row in camera.matrix_world]},
    "wall": WALL,
    "screen": {"corners": [list(v) for v in corners], "spread": SPREAD, "spreadHeight": FAN_HEIGHT,
               "projected": [[round(v.x,8),round(1-v.y,8)] for v in uv], "width":1120,"height":350},
    "cast": {name: {"position": position, "width": size} for name,(position,size,_) in CAST.items()},
    "timing": TIMING,
}
print("PROJECTION",layout["screen"]["projected"])
(ROOT / "lib/projection-blocking.json").write_text(json.dumps(layout,indent=2) + "\n")
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / "lighter-projection.blend"))
for layer, name in (("Personal", "personal"), ("Team", "team")):
    scene.render.filepath = str(HERE / (name + "-blender.png"))
    bpy.ops.render.render(layer=layer, write_still=True)
