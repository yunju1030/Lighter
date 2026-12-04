"""Build the connected Lighter cave, its reference renders and the web export."""
import json
import math
import os
from pathlib import Path

import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / '.asset-cache'
OUTPUT = ROOT / 'scene'
CAMERA = json.loads((OUTPUT / 'camera.json').read_text())

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
mesh_objects = []
render_lights = []
# Longitudinal profiles give the cave an asymmetric silhouette from every viewpoint.
PROFILE = [
    (-18, -0.4, 9.8, 13.5), (-12, -0.0, 8.7, 12.5), (-7, 0.5, 7.5, 11.5),
    (-1, 1.3, 6.4, 9.3), (5, 1.9, 4.7, 6.7), (11, 1.5, 3.5, 5.1),
    (17, 0.8, 3.0, 4.85), (23, -0.7, 3.6, 5.8), (28, -0.95, 3.6, 6.2),
    (33, -0.2, 7.2, 9.2), (38, 0.3, 10.6, 13.5), (45, 0.55, 11.8, 14.5),
    (51, 0.2, 10.2, 12.6), (56, 0.0, 8.1, 10.6),
]

def profile(y):
    for a, b in zip(PROFILE, PROFILE[1:]):
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            t = t * t * (3 - 2 * t)
            return tuple(v + (w - v) * t for v, w in zip(a[1:], b[1:]))
    return PROFILE[-1][1:]

def sample(v):
    return noise.noise_vector(Vector(v), noise_basis='PERLIN_ORIGINAL')[0]

def surface(y, a):
    center, width, height = profile(y)
    c, s = math.cos(a), math.sin(a)
    floor = s < -0.32
    x = center + c * width
    z = 0.05 if floor else (s + 0.32) * height / 1.32
    p = (x * .45, y * .37, z * .42)
    broad = sample((p[0] * .72 + 39, p[1] * .68, p[2] * .87))
    medium = sample((p[0] * 2.3 + 2, p[1] * 1.8, p[2] * 1.5))
    fine = sample((p[0] * 6, p[1] * 5, p[2] * 4))
    layers = math.sin(z * 3.0 - y * .64 + x * .65 + 2.5 * broad) * .12
    amplitude = min(width / 4, 1.35)
    displacement = amplitude * (2.0 * broad + .84 * medium + .28 * fine + 1.4 * layers)
    if floor:
        variation = 1 - .68 * math.exp(-((x - .2) / 3.6)**4) if y > 41 else 1
        z += (displacement * .33 + .08 * math.sin(y * .6 + x)) * variation
    else:
        x += c * displacement + s * (1.1 * math.sin(y * .21) + .4)
        z += displacement * (.36 + .65 * max(s, 0))
    return (x, y + .25 * medium, z)

def mat(name, color, roughness, metal=0, glow=None):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    if glow:
        shader.inputs['Emission Color'].default_value = (*glow[0], 1)
        shader.inputs['Emission Strength'].default_value = glow[1]
    return material

def image_node(tree, path, data=False):
    node = tree.nodes.new('ShaderNodeTexImage')
    node.image = bpy.data.images.load(str(path), check_existing=True)
    if data:
        node.image.colorspace_settings.name = 'Non-Color'
    return node

rock = mat('Iron-stained bedrock', (.24, .20, .17), .69)
tree = rock.node_tree
bsdf = tree.nodes.get('Principled BSDF')
tex = image_node(tree, ASSETS / 'rock_graded.jpg')
tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
normal_image = image_node(tree, ASSETS / 'rock_nor_gl.jpg', True)
normal = tree.nodes.new('ShaderNodeNormalMap')
normal.inputs['Strength'].default_value = 1.08
tree.links.new(normal_image.outputs['Color'], normal.inputs['Color'])
tree.links.new(normal.outputs['Normal'], bsdf.inputs['Normal'])
arm = image_node(tree, ASSETS / 'rock_arm.jpg', True)
channels = tree.nodes.new('ShaderNodeSeparateColor')
tree.links.new(arm.outputs['Color'], channels.inputs['Color'])
tree.links.new(channels.outputs['Green'], bsdf.inputs['Roughness'])
hardware = mat('Oxidized bronze', (.13, .071, .034), .37, .71)
guide = mat('Guide marks | warm brass', (.2, .075, .018), .38, .5, ((1, .31, .065), 2.8))
logo_mat = mat('Lighter | hot ivory', (.40, .23, .093), .32, .48, ((1, .64, .31), 2.2))

def mesh(name, verts, faces, material, uvs=None, bake=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    data.materials.append(material)
    for polygon in data.polygons:
        polygon.use_smooth = bool(uvs)
    if uvs:
        layer = data.uv_layers.new()
        for l in data.loops:
            layer.data[l.index].uv = uvs[l.vertex_index]
    if bake:
        mesh_objects.append(obj)
    return obj

# Split the continuous surface longitudinally for renderer culling and pointer raycasts.
# Adjacent sections use the same position samples and UVs at each boundary.
rings = 114
for section in range(8):
    verts, uv, faces = [], [], []
    rows = 33
    for j in range(rows):
        y = -18 + (section + j / (rows - 1)) * 74 / 8
        for i in range(rings + 1):
            a = -math.pi / 2 + 2 * math.pi * i / rings
            verts.append(surface(y, a))
            center, w, h = profile(y)
            uv.append(((a + math.pi / 2) * 2.98, (y + .14 * verts[-1][2] + .16 * verts[-1][0]) / 2.55))
    for j in range(rows - 1):
        for i in range(rings):
            k = j * (rings + 1) + i
            faces.append((k, k + 1, k + rings + 2, k + rings + 1))
    mesh('Bedrock %02d' % (section + 1), verts, faces, rock, uv)

# Irregular terminating rock face behind the freestanding wordmark.
verts, uv, faces = [], [], []
for j in range(37):
    z = -.5 + j * .45
    for i in range(57):
        x = -13 + i * .46
        y = 54.5 + 1.3 * sample((x * .47, z * .53, 12)) + .43 * sample((x * 1.9, z * 1.8, 20))
        fissure = x - (.54 * (z - 4.5) + .23 * math.sin(z * 1.8))
        y += 2.2 * math.exp(-((fissure / 2.2)**2)) - .78 * math.exp(-(((abs(fissure) - 2.65) / 1.06)**2))
        verts.append((x, y, z))
        uv.append((x / 2.6, z / 2.6))
for j in range(36):
    for i in range(56):
        k = j * 57 + i
        faces.append((k, k + 1, k + 58, k + 57))
mesh('Chamber | terminal stone', verts, faces, rock, uv)

# Poly Haven sandstone scan: trim triangle count, then place as embedded strata.
bpy.ops.import_scene.gltf(filepath=str(ASSETS / 'scan/rock_face_02.gltf'))
scan = next(obj for obj in bpy.context.selected_objects if obj.type == 'MESH')
bpy.context.view_layer.objects.active = scan
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
decimate = scan.modifiers.new('Scan detail budget', 'DECIMATE')
decimate.ratio = .28
bpy.ops.object.modifier_apply(modifier=decimate.name)
scan_source = scan.data
scan_tree = scan_source.materials[0].node_tree
scan_shader = next(node for node in scan_tree.nodes if node.type == 'BSDF_PRINCIPLED')
scan_albedo = scan_shader.inputs['Base Color'].links[0].from_node
scan_albedo.image = bpy.data.images.load(str(ASSETS / 'scan_graded.jpg'))

formations = [
    (-6.0, -6.5, 4.15, (1.75, 1.3, 2.0), .48, -.35),
    (7.81, -1.6, 2.18, (1.5, 1.12, 1.45), -.55, .31),
    (-2.4, 6.2, 2.2, (1.15, .84, 1.04), .68, -.25),
    (5.0, 11.2, 1.95, (1.18, .96, 1.0), -.58, .26),
    (-3.1, 19.0, 1.72, (1.12, .90, 1.01), .7, -.31),
    (2.75, 25.7, 2.22, (1.02, .71, 1.29), -.52, .14),
    (-5.4, 33.9, 3.2, (1.36, 1.3, 1.8), .77, -.25),
    (7.4, 37.0, 4.6, (1.8, 1.42, 2.18), -.53, .23),
    (-9.0, 48.2, 2.8, (1.78, 1.34, 2.3), .60, -.21),
    (9.2, 49.6, 2.1, (1.42, 1.51, 1.72), -.7, .31),
    (-4.4, 3.4, .28, (.59, .57, .30), 2.31, .24),
    (3.2, -5.8, -.32, (.45, .43, .25), -.77, -.19),
]
for i, (x, y, z, scale, turn, lean) in enumerate(formations):
    obj = bpy.data.objects.new('Sandstone strata %02d' % (i + 1), scan_source.copy())
    scene.collection.objects.link(obj)
    obj.location = (x, y, z)
    obj.scale = scale
    obj.rotation_euler = (0,lean,turn)
    mesh_objects.append(obj)
bpy.data.objects.remove(scan, do_unlink=True)

# Angular teeth break the ceiling silhouette at the entrance and the throat.
for i, (cx, cy, depth, wide) in enumerate([
    (-3.8, -2.4, 3.55, 1.65), (4.2, 3.2, 3.2, 1.35), (-1.35, 9.5, 1.45, .72),
    (2.35, 14.3, 1.9, 1.0), (-1.55, 25.9, 1.8, 1.05), (5.4, 39, 4.05, 1.5),
    (-4, 42, 3.1, 1.25), (7.0, 44.7, 4.35, 1.55), (-6.6, 37, 3.6, 1.4),
]):
    z0 = profile(cy)[2] * 1.14
    v, f, uv = [], [], []
    for j in range(13):
        t = j / 12
        for n in range(21):
            a = n * math.tau / 20
            radius = wide * max(.035, ((1 - t) ** .53) * (1 + .26 * math.cos(a * 4 + i) + .18 * math.sin(a * 7 + j * .68)))
            v.append((cx + radius * math.cos(a) + .4 * t, cy + radius * math.sin(a) + .75 * t, z0 - t * (depth + 1.4)))
            uv.append((n / 8, (.5 * z0 - t * (depth + 1.4)) / 2.2))
    for j in range(12):
        for n in range(20):
            k = j * 21 + n
            f.append((k, k + 21, k + 22, k + 1))
    mesh('Ceiling tooth %02d' % i, v, f, rock, uv)

def cube(name, xyz, dims, material, bevel=.04, bake=True):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    if bevel:
        edge = obj.modifiers.new('Eased edges', 'BEVEL')
        edge.width, edge.segments = bevel, 2
        bpy.ops.object.modifier_apply(modifier=edge.name)
    if bake:
        mesh_objects.append(obj)
    return obj

def light(name, xyz, rgb, watts, radius, reach, baked=True):
    data = bpy.data.lights.new(name, 'POINT')
    data.color, data.energy, data.shadow_soft_size = rgb, watts, radius
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = xyz
    if baked:
        render_lights.append((Vector(xyz), rgb, watts, reach))
    return obj

def waypoint(i, x, y, z):
    cube('Guide %02d | base' % i, (x, y, z), (.34, .22, .52), hardware)
    cube('Guide %02d | lamp' % i, (x, y - .118, z + .12), (.18, .022, .042), guide, .008, False)
    light('Guide %02d | grazing pool' % i, (x, y - .44, z + .52), (1, .35, .10), 96, .28, 7)

for i, p in enumerate([(2.4, 1.4, .30), (-.9, 9.2, .30), (2.5, 17.4, .31), (-2.2, 23.5, .33), (1.5, 30.3, .33), (-3.75, 43.2, .32)]):
    waypoint(i + 1, *p)

# Wordmark, hanging above an illuminated incision in the chamber floor.
font = bpy.data.curves.new('Lighter lettering', 'FONT')
font.body, font.align_x, font.align_y = 'LIGHTER', 'CENTER', 'CENTER'
font.size, font.space_character, font.extrude, font.bevel_depth = 1.25, 1.25, .048, .009
logo = bpy.data.objects.new('Reveal | wordmark', font)
scene.collection.objects.link(logo)
logo.location, logo.rotation_euler = (.2, 50.5, 4.75), (math.pi / 2, 0, 0)
font.materials.append(logo_mat)
for name, outline in [
    ('outer', [(0, .69), (.35, .09), (0, -.35), (-.28, .01)]),
    ('inner', [(.039, .41), (.22, .089), (.007, -.15), (-.128, .023)]),
]:
    # The mark itself comprises two offset shapes, with the void left in geometry.
    if name == 'outer':
        outer = outline
    else:
        inner = outline
mesh('Reveal | ember sigil', [(x + .2, 50.48, z + 6.0) for x, z in outer + inner],
     [(3, 7, 4, 0), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3)], logo_mat, bake=False)
cube('Reveal | floor incision', (.2, 49.05, .39), (5.7, .078, .04), guide, .015, False)
cube('Reveal | plinth', (.2, 49.22, .04), (6.6, 1.15, .45), hardware, .13)

light('Entrance | face bounce', (1.6, -5.4, 4.0), (1, .44, .22), 195, 1.1, 15)
light('Entrance | distant amber', (3.4, 1.2, 2.4), (1, .49, .20), 385, .8, 12)
light('Entrance | bounced sky', (-2.35, -8.5, 7.8), (.37, .48, .67), 177, 2.5, 16)
light('Passage | reflected bronze', (-1.45, 15.1, 2.6), (1, .48, .22), 140, .85, 10)
light('Passage | fissure', (1.8, 23.8, 3.75), (.45, .36, .30), 95, 1.15, 9)
light('Chamber | east wall', (6.30, 49.8, 1.9), (1, .45, .16), 2230, 2.3, 17)
light('Chamber | west wall', (-6.9, 48.6, 2.4), (1, .45, .20), 2010, 2.3, 17)
light('Chamber | overhead bounce', (.2, 45.2, 9.0), (.53, .64, .85), 550, 3.2, 17)
light('Chamber | rear gold', (.2, 51.9, 2.0), (1, .40, .13), 1150, 1.5, 13)
torch = light('Torch | interactive key reference', (-2.1, -5.7, 3.4), (1, .54, .22), 1000, .37, 12, False)
world = bpy.data.worlds.new('Moonless Golf | low exposure')
scene.world = world
world.use_nodes = True
tree = world.node_tree
env = tree.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(str(ASSETS / 'moonless_golf.hdr'))
tree.links.new(env.outputs['Color'], tree.nodes.get('Background').inputs['Color'])
tree.nodes.get('Background').inputs['Strength'].default_value = .11

camera_data = bpy.data.cameras.new('Journey camera')
camera_data.sensor_fit = 'VERTICAL'
camera = bpy.data.objects.new('Journey camera', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera

def pose(p):
    camera.location = p['position']
    camera.rotation_euler = (Vector(p['target']) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera_data.angle_y = math.radians(p['fov'])
    bpy.context.view_layer.update()

scene.render.engine = 'CYCLES'
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
scene.cycles.diffuse_bounces = 3
scene.render.resolution_x, scene.render.resolution_y = 1440, 900
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 91
scene.view_settings.view_transform = 'AgX'
scene.view_settings.exposure = -.25

pose(CAMERA[0])
bpy.ops.file.pack_all()
if not os.getenv('LIGHTER_PREVIEW'):
    scene.render.filepath = '//renders/01-entrance.jpg'
    bpy.context.preferences.filepaths.save_version = 0

for label, p, xyz, strength in [
    ('01-entrance', CAMERA[0], (3.7, -5.0, 3.45), 470),
    ('02-passage', CAMERA[3], (1.8, 20.4, 2.6), 195),
    ('03-reveal', CAMERA[-1], (.2, 42, 3.8), 130),
]:
    if os.getenv('LIGHTER_PREVIEW'):
        scene.cycles.samples = 4
        scene.render.resolution_percentage = 48
    pose(p)
    torch.location, torch.data.energy = xyz, strength
    for obj in scene.objects:
        if obj.type == 'LIGHT' and obj.name.startswith('Chamber |'):
            obj.hide_render = label != '03-reveal'
        if obj.name.startswith(('Reveal | wordmark', 'Reveal | ember')):
            obj.hide_render = label != '03-reveal'
    scene.render.filepath = str(OUTPUT / 'renders' / (label + '.jpg'))
    bpy.ops.render.render(write_still=True)

if os.getenv('LIGHTER_PREVIEW'):
    raise SystemExit

for label, p, xyz, strength in [
    ('entrance-mobile', CAMERA[0], (3.7, -5.0, 3.45), 470),
    ('reveal-mobile', CAMERA[-1], (.2, 42, 3.8), 130),
]:
    pose(p)
    camera_data.angle_y = math.radians(76)
    torch.location, torch.data.energy = xyz, strength
    for obj in scene.objects:
        if obj.type == 'LIGHT' and obj.name.startswith('Chamber |'):
            obj.hide_render = label == 'entrance-mobile'
        if obj.name.startswith(('Reveal | wordmark', 'Reveal | ember')):
            obj.hide_render = label == 'entrance-mobile'
    scene.render.resolution_x, scene.render.resolution_y = 670, 1160
    scene.render.filepath = str(ASSETS / (label + '.jpg'))
    bpy.ops.render.render(write_still=True)

# Vertex irradiance bake. Visibility comes from the connected scene BVH, so
# the browser only needs to update shadows for the moving light.
bpy.context.view_layer.update()
vertices, polygons = [], []
for obj in mesh_objects:
    offset = len(vertices)
    vertices.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
    polygons.extend([offset + v for v in face.vertices] for face in obj.data.polygons)
bvh = BVHTree.FromPolygons(vertices, polygons)
for obj in mesh_objects:
    data = obj.data
    transform = obj.matrix_world
    normal_matrix = transform.to_3x3().inverted().transposed()
    layer = data.color_attributes.new(name='BaseIrradiance', type='FLOAT_COLOR', domain='POINT')
    data.color_attributes.active_color = layer
    for vertex in data.vertices:
        co = transform @ vertex.co
        n = (normal_matrix @ vertex.normal).normalized()
        ambient = .022 + .024 * max(0, n.z)
        total = [ambient * .79, ambient * .87, ambient]
        for src, color, watts, reach in render_lights:
            delta = src - co
            dist = delta.length
            if dist > reach or dist < .03:
                continue
            direction = delta / dist
            facing = max(n.dot(direction), 0)
            amount = watts * .015 * facing / (dist * dist + 3)
            amount *= (1 - (dist / reach)**3) ** 2
            if amount < .003:
                continue
            if bvh.ray_cast(co + n * .07 + direction * .02, direction, dist - .15)[0] is not None:
                amount *= .17
            for i in range(3):
                total[i] += amount * color[i]
        layer.data[vertex.index].color = (*[min(c, 1) for c in total], 1.0)

scene.frame_end = 241
scene.render.resolution_x, scene.render.resolution_y = 1440, 900
for mark, key in zip(('Entrance', 'Guide lights', 'First question', 'The throat',
                      'Chamber approach', 'Unveiling', 'Lighter'), CAMERA):
    frame = 1 + round(key['at'] * 240)
    scene.timeline_markers.new(mark, frame=frame)
    pose(key)
    camera.keyframe_insert('location', frame=frame)
    camera.keyframe_insert('rotation_euler', frame=frame)
    camera_data.keyframe_insert('lens', frame=frame)
scene.frame_set(1)
torch.location, torch.data.energy = (3.7, -5, 3.45), 470
scene.render.filepath = '//renders/01-entrance.jpg'
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            area.spaces.active.region_3d.view_perspective = 'CAMERA'
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / 'lighter-cave.blend'), compress=True)

bpy.ops.object.select_all(action='DESELECT')
for obj in scene.objects:
    if obj.type in ('MESH', 'FONT'):
        obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(ASSETS / 'cave-source.glb'), use_selection=True,
                          export_yup=True, export_vertex_color='NAME', export_vertex_color_name='BaseIrradiance', export_all_vertex_colors=False, export_image_format='JPEG',
                          export_jpeg_quality=83, export_apply=True)
