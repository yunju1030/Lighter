"""Run Blender in background with: blender -b -t 4 -P scene/build_intro.py"""
from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def xyz(x, y, z):
    """Author dimensions in the same Y-up, Z-front coordinates used on the web."""
    return (x, -z, y)


def rgb(value):
    channels = [int(value[index:index + 2], 16) / 255 for index in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels)


def material(name, color, roughness, metallic=0, coat=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb(color), 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Coat Weight"].default_value = coat
    if emission:
        shader.inputs["Emission Color"].default_value = (*rgb(color), 1)
        shader.inputs["Emission Strength"].default_value = emission
    mat.diffuse_color = (*rgb(color), 1)
    return mat


ivory = material("Cool white porcelain", "E5EDF8", .27, .04, .38)
warm = material("Silver porcelain trim", "A9B8CB", .34, .09)
rubber = material("Graphite rubber", "293344", .53)
chrome = material("Satin titanium", "79899D", .29, .64)
visor = material("Tinted visor", "111A2B", .24, .19, .42)
eye_socket = material("Eye sockets", "214D79", .26, .24)
eye = material("Blue phosphor", "53C7FF", .29, emission=1.35)
crt_plastic = material("CRT cool white ABS", "C7D3E4", .46, .02, .13)
crt_bezel = material("CRT faceplate", "E1EAF6", .39, .02, .18)
crt_inset = material("CRT inner bevel", "929FB4", .52, .05)
crt_glass = material("CRT glass", "16253B", .22, .17, .5)
led = material("Power diode", "537DA7", .36)
ink = material("Muted device print", "687A90", .61)
floor = material("Cool white cyclorama", "FAFCFF", .8)


def finish(obj, name, mat, parent):
    obj.name = name
    obj.parent = parent
    obj.data.materials.append(mat)
    return obj


def pivot(name, parent=None):
    obj = bpy.data.objects.new(name, None)
    scene.collection.objects.link(obj)
    obj.parent = parent
    return obj


def box(name, center, size, radius, mat, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz(*center))
    obj = bpy.context.object
    finish(obj, name, mat, parent)
    obj.scale = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if radius:
        bevel = obj.modifiers.new("Molded edges", "BEVEL")
        bevel.width = radius
        bevel.segments = 5
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
        normal = obj.modifiers.new("Face normals", "WEIGHTED_NORMAL")
        normal.keep_sharp = True
    return obj


def orb(name, center, radii, mat, parent):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=xyz(*center))
    obj = finish(bpy.context.object, name, mat, parent)
    obj.scale = (radii[0], radii[2], radii[1])
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj


def surface(name, parent, mat, center, profiles, exponent):
    """Create a shaped bezel or convex lens from nested superellipse rings."""
    vertices, faces = [], []
    steps = 80
    for width, height, depth in profiles:
        for index in range(steps):
            angle = 2 * pi * index / steps
            x, y = cos(angle), sin(angle)
            vertices.append(xyz(center[0] + width * abs(x)**exponent * (1 if x >= 0 else -1),
                                center[1] + height * abs(y)**exponent * (1 if y >= 0 else -1),
                                center[2] + depth))
    for ring in range(len(profiles) - 1):
        for index in range(steps):
            a = ring * steps + index
            b = ring * steps + (index + 1) % steps
            faces.append((a, b, b + steps, a + steps))
    if profiles[-1][0] < .01:
        faces.append(tuple(range((len(profiles) - 1) * steps, len(profiles) * steps)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    finish(obj, name, mat, parent)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    if name == "Screen":
        uv = mesh.uv_layers.new(name="Glass projection")
        for loop in mesh.loops:
            x, _, y = vertices[loop.vertex_index]
            uv.data[loop.index].uv = ((x - center[0]) / 1.73 + .5, (y - center[1]) / 1.252 + .5)
    return obj


robot_turn = pivot("Robot turn")
robot = pivot("Robot", robot_turn)
orb("Main porcelain shell", (0, .035, -.015), (.85, .745, .647), ivory, robot)
orb("Underside collar", (0, -.664, -.025), (.302, .070, .247), warm, robot)
orb("Lift plate", (0, -.718, -.025), (.252, .043, .207), chrome, robot)
orb("Lift inset", (0, -.743, -.025), (.179, .025, .145), rubber, robot)
for side in (-1, 1):
    orb("Side joint", (side * .785, .014, .015), (.098, .28, .255), rubber, robot)
    orb("Side shell", (side * .839, .014, .015), (.106, .251, .227), ivory, robot)
    orb("Side inset", (side * .927, .014, .016), (.025, .125, .113), warm, robot)
    orb("Side pin", (side * .943, .014, .016), (.018, .065, .059), chrome, robot)

surface("Visor rim", robot, warm, (0, .07, .059), [
    (.699, .509, .392), (.69, .495, .467), (.659, .466, .496), (.638, .439, .511)
], .72)
surface("Visor gasket", robot, rubber, (0, .07, .059), [
    (.659, .466, .494), (.648, .451, .515), (.632, .435, .527)
], .72)
surface("Curved black visor", robot, visor, (0, .07, .059), [
    (.638, .44, .514), (.627, .427, .548), (.565, .381, .612), (.46, .316, .662),
    (.34, .234, .699), (.21, .144, .722), (.096, .066, .730), (.001, .001, .732)
], .72)

eyes = pivot("Eyes", robot)
for side in (-1, 1):
    x = side * .218
    orb("Eye dark surround", (x, .106, .775), (.091, .139, .030), eye_socket, eyes)
    orb("Green eye", (x, .106, .798), (.061, .112, .023), eye, eyes)

crt = pivot("CRT")
box("Rear cabinet", (0, -.011, -.329), (2.16, 1.77, 1.44), .20, crt_plastic, crt)
box("Seam under bezel", (0, .015, .225), (2.392, 2.0, .38), .15, crt_inset, crt)
for side in (-1, 1):
    box("Low rubber foot", (side * .75, -.987, -.04), (.32, .102, 1.37), .045, rubber, crt)
    for index in range(8):
        box("Recessed side vent", (side * 1.079, .409 - index * .081, -.37), (.012, .026, .71), .006, ink, crt)
for index in range(10):
    box("Top ventilation", (.2 + index * .07, .873, -.37), (.025, .012, .48), .005, ink, crt)

surface("Thick molded bezel", crt, crt_bezel, (0, .02, 0), [
    (1.168, .967, .285), (1.225, 1.01, .36), (1.224, 1.01, .44), (1.181, .969, .497),
    (1.103, .889, .513), (.971, .738, .527), (.922, .682, .563), (.871, .631, .584)
], .36)
surface("Glass recess", crt, crt_inset, (0, .02, 0), [
    (.92, .682, .561), (.895, .653, .587), (.874, .634, .588), (.851, .612, .575)
], .42)
surface("Screen", crt, crt_glass, (0, .02, 0), [
    (.865, .626, .583), (.808, .585, .608), (.688, .498, .639), (.535, .386, .663),
    (.362, .262, .681), (.176, .128, .690), (.001, .001, .693)
], .45)
box("Power inset", (.807, -.749, .499), (.233, .082, .059), .024, crt_inset, crt)
box("Power button", (.848, -.747, .531), (.103, .051, .034), .012, warm, crt)
orb("Power diode", (.744, -.747, .535), (.019, .019, .009), led, crt)
for index in range(3):
    box("Bezel indicator groove", (-.779 + index * .048, -.748, .521), (.023, .012, .008), .003, ink, crt)


def marker(name, position):
    obj = pivot(name)
    obj.location = xyz(*position)
    return obj


marker("Robot home", (0, 1.645, 0))
marker("Robot side", (-1.43, 1.27, .37))
marker("CRT settled", (1.04, 1.038, -.2))
marker("Camera home", (0, 2.15, 10.9))
marker("Camera home target", (0, 1.63, 0))
marker("Camera pair", (.22, 2.41, 10.6))
marker("Camera pair target", (.12, 1.44, .03))

# Clip lengths and the bounce curve are read directly from the exported scene.
scene.render.fps = 30
for frame, height, pitch, stretch in [
    (1, 1.07, -.19, 1.04), (10, .42, .09, 1.04), (16, -.14, .16, .91),
    (23, .265, -.10, 1.035), (32, -.052, .06, .965), (37, .084, -.04, 1.015),
    (46, 0, 0, 1)
]:
    robot.location = xyz(0, height, 0)
    robot.rotation_euler.x = pitch
    robot.scale = (1, 1, stretch)
    for prop in ("location", "rotation_euler", "scale"):
        robot.keyframe_insert(prop, frame=frame)
robot.animation_data.action.name = "Arrival"

for frame, yaw in [(1, 0), (9, 0), (17, .29), (26, .71), (31, .62),
                   (37, .665), (43, .66), (84, .66), (93, .43)]:
    robot_turn.rotation_euler.z = yaw
    robot_turn.keyframe_insert("rotation_euler", index=2, frame=frame)
robot_turn.animation_data.action.name = "Discovery"
scene.frame_set(93)

def point_at(obj, target):
    obj.rotation_euler = (Vector(xyz(*target)) - obj.location).to_track_quat("-Z", "Y").to_euler()


for name, position, target, power, size, color in [
    ("Studio key", (-3.8, 6, 4), (0, 1.25, 0), 650, 5, (.94, .97, 1)),
    ("Studio fill", (4.3, 3.1, 3.2), (0, 1.1, 0), 390, 4, (.75, .88, 1)),
    ("Studio rim", (1.4, 5, -3.5), (0, 1.2, 0), 510, 3.5, (1, 1, 1)),
]:
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.shape = "DISK"
    data.size = size
    data.color = color
    light = bpy.data.objects.new(name, data)
    scene.collection.objects.link(light)
    light.location = xyz(*position)
    point_at(light, target)

camera_data = bpy.data.cameras.new("Intro camera")
camera_data.sensor_fit = "VERTICAL"
camera_data.angle_y = 36 * pi / 180
camera = bpy.data.objects.new("Intro camera", camera_data)
scene.collection.objects.link(camera)
camera.location = bpy.data.objects["Camera pair"].location
point_at(camera, (.12, 1.44, .03))
scene.camera = camera
scene.world = bpy.data.worlds.new("White studio")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = .45
bpy.context.preferences.filepaths.save_version = 0
scene.render.resolution_x = 1440
scene.render.resolution_y = 900

# Save the authoring layout with both props visible. Export them around their local pivots.
stage = box("Studio floor", (0, -.11, 0), (200, .2, 200), 0, floor)
robot_side = bpy.data.objects["Robot side"]
crt_home = bpy.data.objects["CRT settled"]
robot_turn.parent = robot_side
crt.parent = crt_home
crt_home.rotation_euler.z = -.43
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "scene" / "lighter-intro.blend"))
robot_turn.parent = None
crt.parent = None
for obj in bpy.context.view_layer.objects:
    obj.select_set(obj not in [stage] and obj.type != "LIGHT")
bpy.ops.export_scene.gltf(
    filepath=str(ROOT / "public" / "intro" / "lighter.glb"),
    use_selection=True, export_cameras=True, export_apply=True,
    export_animations=True, export_animation_mode="ACTIONS",
)
