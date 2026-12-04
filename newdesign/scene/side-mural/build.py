"""Carve a shallow mural recess in the original cave and project its pigment."""
from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
WORK = HERE.parents[1] / '.asset-cache' / 'side-mural'
scene = bpy.context.scene
cave = [obj for obj in scene.objects if obj.name.startswith(('Bedrock ', 'Sandstone strata '))]
carved = [scene.objects[name] for name in ('Bedrock 04', 'Bedrock 05')]

def ramp(value, lo, hi):
    x = min(1, max(0, (value-lo)/(hi-lo)))
    return x*x*(3-2*x)

# Recess the rock face along a single, gently angled plane. Feather the
# cut into the existing wall and floor, keeping the cave silhouette.
for obj in carved:
    for vertex in obj.data.vertices:
        x, y, z = vertex.co
        lateral = ramp(x, 1.0, 1.62)
        along = ramp(y, 14.0, 16.35) * (1-ramp(y, 21.68, 24.1))
        vertical = ramp(z, .12, .77) * (1-ramp(z, 3.52, 4.43))
        weight = lateral * along * vertical
        face = 3.24 - .43*(y-18.85) + .027*sin(y*3.4+z*2.8) + .019*cos(z*7.3-y*.85)
        vertex.co.x += (face-x)*weight
    obj.data.update()
bpy.context.view_layer.update()
vertices, polygons = [], []
for obj in cave:
    start = len(vertices)
    vertices.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
    polygons.extend([start+i for i in face.vertices] for face in obj.data.polygons)
wall = BVHTree.FromPolygons(vertices, polygons)
Y0, LENGTH, Z0, HEIGHT = 16.45, 5.15, .78, 2.68

def wall_point(y, z):
    p, normal, _, _ = wall.ray_cast(Vector((.6, y, z)), Vector((1,0,0)), 8)
    if p is None:
        raise RuntimeError(f'Wall projection missed at {y}, {z}')
    return p, normal

nx, nz = 148, 60
verts, uv, faces = [], [], []
for j in range(nz+1):
    v = j/nz
    for i in range(nx+1):
        u=i/nx
        p, normal=wall_point(Y0+LENGTH*u,Z0+HEIGHT*v)
        verts.append(p+normal*.026)
        uv.append((u,v))
for j in range(nz):
    for i in range(nx):
        k=j*(nx+1)+i
        faces.append((k,k+nx+1,k+nx+2,k+1))

def painting(name, filename):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    layer=mesh.uv_layers.new()
    for loop in mesh.loops:
        layer.data[loop.index].uv=uv[loop.vertex_index]
    for face in mesh.polygons:
        face.use_smooth=True
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    mat.surface_render_method='DITHERED'
    tree=mat.node_tree
    bsdf=tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value=.90
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.image=bpy.data.images.load(str(WORK/filename))
    tree.links.new(tex.outputs['Color'],bsdf.inputs['Base Color'])
    tree.links.new(tex.outputs['Alpha'],bsdf.inputs['Alpha'])
    mesh.materials.append(mat)
    ob=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(ob)
    return ob

mural=painting('Frieze_ochre','frieze.png')
joy=painting('Frieze_joy','joy.png')
# Slightly separate the transparent pigment layers while keeping both on the rock.
joy.location.x=-.008
target=bpy.data.objects.new('Cancel_pigment_target',None)
scene.collection.objects.link(target)
target.location=wall_point(Y0+LENGTH*.58,Z0+HEIGHT*.52)[0]
with bpy.data.libraries.load(str(HERE.parent/'mural/lighter-mural.blend'),link=False) as (source, data):
    data.objects=[name for name in source.objects if name.startswith(('Bat_','BatBody_','BatHead_','BatClaw','WingL_','WingR_','EarL_','EarR_')) and not name.endswith(('_06','_07'))]
props=[mural,joy,target,*carved]
bats=[]
for ob in data.objects:
    scene.collection.objects.link(ob)
    props.append(ob)
    if not ob.name.startswith('Bat_'):
        continue
    i=int(ob.name.split('_')[-1])-1
    y=target.location.y-.66+i*.30
    z=target.location.z+.52+.10*sin(i*2)
    p,_=wall_point(y,z)
    ob.location=p+Vector((-.37-.14*cos(i),0,0))
    ob.rotation_euler.z=-pi/2+.20*sin(i*2)
    ob.scale*=.43
    bats.append(ob)

bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version=0
# Preserve the original Blender and GLB files, with the new wall as an add-on.
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'lighter-side-mural.blend'),compress=True)
bpy.ops.object.select_all(action='DESELECT')
for ob in props:
    ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(WORK/'source.glb'),use_selection=True,export_yup=True,
    export_image_format='AUTO',export_animations=False,export_apply=True,
    export_vertex_color='NAME',export_vertex_color_name='BaseIrradiance',export_all_vertex_colors=False)

if scene.camera.animation_data:
    scene.camera.animation_data_clear()
if scene.camera.data.animation_data:
    scene.camera.data.animation_data_clear()
camera=scene.camera
camera.location=(.05,13.60,2.2)
camera.rotation_euler=(target.location-Vector(camera.location)).to_track_quat('-Z','Y').to_euler()
camera.data.angle_y=.90
torch=bpy.data.objects.new('Wall study torch',bpy.data.lights.new('Wall study torch','POINT'))
scene.collection.objects.link(torch)
torch.location=(.75,16.8,3.32)
torch.data.energy=390
torch.data.color=(1,.69,.42)
torch.data.shadow_soft_size=.57
scene.render.resolution_x=1120
scene.render.resolution_y=700
scene.cycles.samples=10
# Keep the distant part of the study dark while retaining HDRI reflections.
world = scene.world.node_tree
output = next(node for node in world.nodes if node.type == 'OUTPUT_WORLD')
original = output.inputs['Surface'].links[0].from_socket
dark = world.nodes.new('ShaderNodeBackground')
dark.inputs['Color'].default_value = (.004,.003,.002,1)
mix = world.nodes.new('ShaderNodeMixShader')
camera_ray = world.nodes.new('ShaderNodeLightPath').outputs['Is Camera Ray']
world.links.new(camera_ray, mix.inputs[0])
world.links.new(original, mix.inputs[1])
world.links.new(dark.outputs[0], mix.inputs[2])
world.links.new(mix.outputs[0], output.inputs['Surface'])
for obj in scene.objects:
    if obj.name.startswith(('Reveal | wordmark','Reveal | ember','Chamber |')):
        obj.hide_render=True
for name, revealed in [('before',False),('after',True)]:
    joy.hide_render=not revealed
    for bat in bats:
        bat.hide_render=revealed
        for child in bat.children:
            child.hide_render=revealed
    scene.render.filepath=str(HERE/(name+'.jpg'))
    bpy.ops.render.render(write_still=True)
