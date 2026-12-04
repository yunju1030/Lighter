"""Build the continuous frieze, the folded bat colony and the exit fissure in Blender."""
import json
import math as m
import os
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector, noise

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CACHE = ROOT / '.asset-cache'
OUTPUT = CACHE / 'mural'
RENDERS = HERE / 'renders'
RENDERS.mkdir(exist_ok=True)
KEYS = json.loads((HERE / 'path.json').read_text())
rng = Random(77417)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def texture(tree, filename, uv='Detail', data=False):
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(str(filename), check_existing=True)
    if data:
        tex.image.colorspace_settings.name = 'Non-Color'
    coord = tree.nodes.new('ShaderNodeUVMap')
    coord.uv_map = uv
    tree.links.new(coord.outputs['UV'], tex.inputs['Vector'])
    return tex

def material(name, color, rough=.83, metal=0, emit=None, albedo=None, normal=False, mural=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*emit[0], 1)
        bsdf.inputs['Emission Strength'].default_value = emit[1]
    if albedo:
        diffuse = texture(tree, albedo, 'Panel' if mural else 'Detail')
        if mural:
            diffuse.extension = 'EXTEND'
        tree.links.new(diffuse.outputs['Color'], bsdf.inputs['Base Color'])
    if normal:
        top = texture(tree, CACHE/'rock_nor_gl.jpg', data=True)
        node = tree.nodes.new('ShaderNodeNormalMap')
        node.uv_map = 'Detail'
        node.inputs['Strength'].default_value = .82
        tree.links.new(top.outputs['Color'], node.inputs['Color'])
        tree.links.new(node.outputs['Normal'], bsdf.inputs['Normal'])
    return mat

bedrock = material('Weathered limestone', (.31,.25,.20), albedo=CACHE/'rock_graded.jpg', normal=True)
hide = material('Bat | charcoal membrane', (.022,.013,.008), .95)
amber = material('Exit | distant warm light', (.42,.19,.053), .95, emit=((1,.46,.14),1.8))
filament = material('Exit | distant pale light', (.8,.53,.24), .97, emit=((1,.69,.32),2.5))

def mesh(name, verts, polys, mat, uv=None, panel=None, bake=False, parent=None, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], polys)
    data.update()
    ob = bpy.data.objects.new(name,data)
    scene.collection.objects.link(ob)
    ob.parent = parent
    if mat:
        data.materials.append(mat)
    for face in data.polygons:
        face.use_smooth = smooth
    for coords,label in [(uv,'Detail'),(panel,'Panel')]:
        if coords is None:
            continue
        layer = data.uv_layers.new(name=label)
        for loop in data.loops:
            layer.data[loop.index].uv = coords[loop.vertex_index]
    if bake:
        irradiance = data.color_attributes.new(name='BaseIrradiance',type='FLOAT_COLOR',domain='POINT')
        colors = []
        for x,y,z in verts:
            d = .022 + .012*(1-z/9) + .012*max(0,m.sin((x+10)*.23))
            if mat != bedrock:
                d *= .84 + .18*m.cos(x*.63+z*.55)
            colors.extend((d, d*.92, d*.82, 1))
        irradiance.data.foreach_set('color', colors)
    return ob

def perlin(x,y,z):
    return noise.noise_vector(Vector((x,y,z)), noise_basis='PERLIN_ORIGINAL')[0]

def wall_depth(x,z):
    shelf = .45*m.sin(x*.29+.1) + .22*m.sin(x*.59+z*.14)
    strata = .105*m.sin(z*2.38 + m.sin(x*.53)*1.2 + x*.18) + .065*m.sin(z*8.6+x*.54)
    shape = .72*perlin(x*.23, z*.41, 6) + .25*perlin(x*.91,z*.92, 7) + .09*perlin(x*3.42,z*2.98,3)
    return .78+shelf+strata+shape

def hole(z):
    taper = max(0, m.sin(m.pi * min(1, max(0, (z-.43)/(3.82-.43)))))**.32
    if z <= .43 or z >= 3.82:
        taper = 0
    radius = (.64 - .079*z + .062*m.sin(z*6.2) + .029*m.sin(z*15.0))*taper
    return 52 + .15*m.sin(z*1.49), radius

def wall(name, x0, width, mat, mural=False, cut=False):
    nz = 104
    verts,faces,uv,panel = [],[],[],[]
    # Each bank of the fissure terminates at its own irregular edge. This keeps
    # the aperture continuous without stair-steps from deleted grid faces.
    spans = ('left','right') if cut else ('wall',)
    for bank in spans:
        nx = max(52, round(width * (7 if cut else 12)))
        begin = len(verts)
        for j in range(nz+1):
            z = j*8.6/nz
            center, radius = hole(z)
            lo = center+radius if bank=='right' else x0
            hi = center-radius if bank=='left' else x0+width
            for i in range(nx+1):
                x = lo + (hi-lo)*i/nx
                verts.append((x,wall_depth(x,z),z))
                uv.append(((x+3.4)/3.55,z/3.55))
                panel.append(((x-x0)/width,j/nz))
        for j in range(nz):
            for i in range(nx):
                k = begin + j*(nx+1)+i
                faces.append((k,k+1,k+nx+2,k+nx+1))
    mesh(name,verts,faces,mat,uv,panel if mural else None,True,smooth=True)

for i in range(5):
    pigment = material(f'Pigment | panel {i+1:02}',(.6,.47,.34), albedo=OUTPUT/f'panel-{i+1}.jpg', normal=True, mural=True)
    wall(f'Wall_{i+1:02}',-3.4+12*i,12,pigment,True,i==4)
for i, x in [(-1,-15.4),(5,56.6)]:
    mat = material(f'Limestone | margin {i}',(.6,.47,.34), albedo=OUTPUT/f'panel-{i+1}.jpg', normal=True, mural=True)
    wall('Wall_approach' if i<0 else 'Wall_beyond',x,12,mat,True)

# The underside frames the images with uneven limestone curtains. The floor
# continues along the same wall and falls gently away from the torch.
def envelope(name,x0,x1,roof):
    verts, faces, uv = [],[],[]
    nx,ny = 144,26
    for j in range(ny+1):
        t = j/ny
        for i in range(nx+1):
            x = x0+(x1-x0)*i/nx
            y = 1.8 - 19*t
            fold = .60*perlin(.24*x, y*.45, 17) + .28*perlin(.77*x,.98*y,9)
            if roof:
                shelf = m.exp(-((x-52.2)/3.7)**2)*2.36 + m.exp(-((x+.5)/4.8)**2)*.75
                z = 8.65 + .42*m.cos(x*.47) - shelf*m.exp(-((y+.38)/2.4)**2)
                z -= 2.62*(t**1.95) + fold + .34*m.sin(x*.22+y*2)
            else:
                z = -.23 + .72*fold + .11*m.sin(x*.79+y*1.28) - .20*m.sin(t*2)
            verts.append((x,y,z))
            uv.append((x/3.55,y/3.55))
    for j in range(ny):
        for i in range(nx):
            k=j*(nx+1)+i
            winding=(k,k+1,k+nx+2,k+nx+1)
            faces.append(winding if roof else winding[::-1])
    mesh(name,verts,faces,bedrock,uv,bake=True,smooth=True)

for i in range(4):
    x0,x1=-16+i*21,-16+(i+1)*21
    envelope(f'Roof_{i+1:02}',x0,x1,True)
    envelope(f'Floor_{i+1:02}',x0,x1,False)

# Recess returns behind the cut create a real aperture, including at oblique angles.
for sign, label in [(-1,'west'),(1,'east')]:
    verts,uv,faces=[],[],[]
    for i in range(55):
        z=.43+i*(3.82-.43)/54
        center, width = hole(z)
        x=center + sign * (width + .016)
        verts += [(x,wall_depth(x,z)-.045,z),(x+sign*.18,2.0,z),(x+sign*.31,3.7,z)]
        uv += [(0,z/2.8),(.6,z/2.8),(1.2,z/2.8)]
    for i in range(54):
        for l in range(2):
            k=i*3+l
            face=(k,k+1,k+4,k+3)
            faces.append(face if sign==-1 else face[::-1])
    mesh('Jamb_'+label,verts,faces,bedrock,uv,bake=True,smooth=True)

# A narrow warm chamber is visible through the jagged cut. Its two lip stones
# can move apart for an instant during entry.
for side in (-1,1):
    verts, uv, faces = [], [], []
    for i in range(39):
        z = i * .12
        radius = .26 + .079*m.sin(z*6.2) + .08*m.sin(z*2.1) + .021*m.sin(z*14)
        x = 52.035 + .10*m.sin(z*1.4) + side*radius
        verts.extend([(x,3.75,z),(x+side*2.5,3.87,z)])
        uv.extend([(x/3.55,z/3.55),((x+side*2.5)/3.55,z/3.55)])
        if i:
            k = (i-1)*2
            face = (k,k+1,k+3,k+2)
            faces.append(face if side>0 else face[::-1])
    mesh('Exit_lip_'+('L' if side==-1 else 'R'),verts,faces,bedrock,uv,bake=True)
mesh('Exit_inner',[(47.85,5,-.2),(56.2,5,-.2),(56.2,5,5.2),(47.85,5,5.2)],[(0,1,2,3)],amber)
mesh('Exit_core',[(51.8,4.96,.45),(52.70,4.96,.25),(52.39,4.96,3.11),(52.10,4.96,4.02)],[(0,1,2,3)],filament)

# Reused CC0 sandstone scan, reshaped into a near-plane foreground and the low roost.
bpy.ops.import_scene.gltf(filepath=str(CACHE/'scan/rock_face_02.gltf'))
source = next(ob for ob in bpy.context.selected_objects if ob.type=='MESH')
bpy.context.view_layer.objects.active = source
bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
decimate=source.modifiers.new('Web mesh budget','DECIMATE')
decimate.ratio=.16
bpy.ops.object.modifier_apply(modifier=decimate.name)
scan_data=source.data
scan_mat=scan_data.materials[0]
tree=scan_mat.node_tree
shader=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
shader.inputs['Base Color'].links[0].from_node.image=bpy.data.images.load(str(CACHE/'scan_graded.jpg'))
bpy.data.objects.remove(source,do_unlink=True)

placements=[
 (-7.6,-4.6,1.05,(1.46,1.22,1.48),.47,.24), (-4.6,-3.2,7.4,(1.64,1.2,1.24),.58,-.17),
 (8.0,-.28,.00,(.69,.49,.44),.2,.19), (19.4,.10,.1,(1.05,.53,.47),.63,.22),
 (30.4,-.23,7.6,(.82,.65,.53),-.5,.31), (42.9,-.06,.15,(.77,.58,.48),-.66,-.15),
 (50.15,.83,5.82,(.93,.57,.52),.18,.22), (53.72,.82,5.73,(.91,.69,.62),-.43,-.36),
 (57.9,-.3,1.52,(1.3,.53,.79),.35,.31),
]
for i, (x,y,z,scale,angle,tilt) in enumerate(placements):
    rock=bpy.data.objects.new(f'Scan_{i:02}',scan_data)
    scene.collection.objects.link(rock)
    rock.location,rock.scale,rock.rotation_euler=(x,y,z),scale,(0,tilt,angle)

# The dark rock fringe that the bats hang from. Stepped shelves break its silhouette.
verts,uv,faces=[],[],[]
for k in range(76):
    x=47.6+k*9.2/75
    irregular=.42*perlin(x*.59,1.07,3)+.20*m.sin(x*2.1)+.08*m.sin(x*7.7)
    for j in range(12):
        a=j*m.tau/11
        z=5.97 + m.sin(a)*(.58+irregular) + irregular*.65
        y=.18+m.cos(a)*(1.12+irregular) + .3*m.sin(x*.8)
        verts.append((x,y,z))
        uv.append((x/2.8,j/3))
for k in range(75):
    for j in range(11):
        i=k*12+j
        faces.append((i,i+12,i+13,i+1))
mesh('Roost_stone',verts,faces,bedrock,uv,bake=True,smooth=True)

def empty(name, coords):
    o=bpy.data.objects.new(name,None)
    scene.collection.objects.link(o)
    o.location=coords
    return o

def oval(name,location,scale,mat,parent):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,radius=1)
    o=bpy.context.object
    o.name,o.parent,o.location,o.scale=name,parent,location,scale
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth=True
    return o

def wing(name,sign,parent):
    verts=[(0,0,.05),(.34,-.06,.45),(.78,.02,.57),(1.22,.13,.36),
           (1.01,.07,.03),(.77,.035,-.22),(.62,-.01,-.11),(.41,.04,-.36),(.26,-.02,-.23),(.09,.016,-.23),
           (.30,-.073,.055)]
    verts=[(sign*x,y,z) for x,y,z in verts]
    faces=[(10,j,(j+1)%10) for j in range(10)]
    if sign==-1:
        faces=[f[::-1] for f in faces]
    obj=mesh(name,verts,faces,hide,parent=parent,smooth=True)
    solid=obj.modifiers.new('Membrane thickness','SOLIDIFY')
    solid.thickness=.027
    return obj

bat_spots=[(50.38,4.83,.59),(51.2,4.72,.74),(51.78,4.37,.77),(52.53,4.49,.83),(53.26,4.90,.68),
           (54.16,5.20,.50),(49.24,5.03,.51)]
bats=[]
for i,(x,z,size) in enumerate(bat_spots):
    bat=empty(f'Bat_{i+1:02}',(x,-.94+.12*m.sin(i*2.4),z))
    bat.scale=(size,size,size)
    bat.rotation_euler=(.10*m.sin(i),.05*m.cos(i),.14*m.cos(i*2))
    body=oval(f'BatBody_{i+1:02}',(0,0,-.20),(.148,.13,.34),hide,bat)
    oval(f'BatHead_{i+1:02}',(.01,-.034,-.56),(.135,.12,.14),hide,bat)
    for side in [-1,1]:
        letter='L' if side==-1 else 'R'
        ear=[(side*.08,-.066,-.6),(side*.12,-.08,-.76),(side*.031,-.111,-.644),(side*.065,.022,-.64)]
        mesh(f'Ear{letter}_{i+1:02}',ear,[(0,1,2),(0,3,1),(0,2,3),(1,3,2)],hide,parent=bat)
        w=wing(f'Wing{letter}_{i+1:02}',side,bat)
        w.location=(side*.12,-.003,-.21)
        w.rotation_euler=(-.27,side*(1.42+.11*m.sin(i*2.61)),side*.19)
    for side in [-1,1]:
        o=oval(f'BatClaw{side}_{i+1:02}',(side*.062,.035,.245),(.026,.028,.22),hide,bat)
        o.rotation_euler.y=side*.15
    bats.append(bat)

world=bpy.data.worlds.new('Cave penumbra')
world.use_nodes=True
scene.world=world
tree=world.node_tree
env=tree.nodes.new('ShaderNodeTexEnvironment')
env.image=bpy.data.images.load(str(CACHE/'moonless_golf.hdr'),check_existing=True)
tree.links.new(env.outputs['Color'],tree.nodes.get('Background').inputs['Color'])
tree.nodes.get('Background').inputs['Strength'].default_value=.18
indirect = tree.nodes.get('Background')
camera_bg = tree.nodes.new('ShaderNodeBackground')
camera_bg.inputs['Color'].default_value=(.007,.004,.003,1)
light_path=tree.nodes.new('ShaderNodeLightPath')
mix=tree.nodes.new('ShaderNodeMixShader')
tree.links.new(light_path.outputs['Is Camera Ray'],mix.inputs[0])
tree.links.new(indirect.outputs[0],mix.inputs[1])
tree.links.new(camera_bg.outputs[0],mix.inputs[2])
tree.links.new(mix.outputs[0],tree.nodes.get('World Output').inputs['Surface'])


def lamp(name,xyz,target,energy,color,kind='AREA',size=2.0):
    data=bpy.data.lights.new(name,kind)
    data.energy,data.color=energy,color
    if kind=='AREA':
        data.shape='DISK'
        data.size=size
    else:
        data.shadow_soft_size=size
        data.spot_size=m.radians(84)
        data.spot_blend=.77
    o=bpy.data.objects.new(name,data)
    scene.collection.objects.link(o)
    o.location=xyz
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
    return o

bounce1=lamp('Entrance | weak reflected ember',(-4,-5,5.1),(2,.5,3.7),63,(.78,.57,.40),size=6)
bounce2=lamp('Exit | reflected ember',(49.6,-3.8,5.4),(52,1,2.64),63,(1,.46,.20),size=3.3)
torch=lamp('Torch | grazing light',(-1,-3.5,3.4),(2,.7,3.8),750,(1,.54,.27),'SPOT',.30)
lens=bpy.data.cameras.new('Frieze camera')
lens.sensor_fit='VERTICAL'
camera=bpy.data.objects.new('Frieze camera',lens)
scene.collection.objects.link(camera)
scene.camera=camera

def camera_pose(p, portrait=False):
    camera.location=p['position']
    if portrait:
        camera.location.y-=1.0
    camera.rotation_euler=(Vector(p['target'])-camera.location).to_track_quat('-Z','Y').to_euler()
    vfov = p['fov'] if not portrait else 68
    lens.angle_y=m.radians(vfov)

def stage(p, xyz, aim, strength, open_exit, hanging):
    camera_pose(p)
    torch.location=xyz
    torch.rotation_euler=(Vector(aim)-torch.location).to_track_quat('-Z','Y').to_euler()
    torch.data.energy=strength
    bounce1.hide_render=open_exit
    bounce2.hide_render=not open_exit
    for o in bats:
        o.hide_render=not hanging
        for child in o.children:
            child.hide_render=not hanging
    for mat, amount in [(amber,1.55),(filament,2.15)]:
        mat.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=amount if open_exit else .002

scene.render.engine='CYCLES'
scene.cycles.use_denoising=True
scene.cycles.samples=12
scene.cycles.max_bounces=4
scene.render.resolution_x,scene.render.resolution_y=1440,900
scene.render.image_settings.file_format='JPEG'
scene.render.image_settings.quality=91
scene.view_settings.view_transform='AgX'
scene.view_settings.exposure=.22

preview='MURAL_PREVIEW' in os.environ
if preview:
    scene.render.resolution_percentage=52
    scene.cycles.samples=5

views=[
 ('01-entrance',KEYS[0],(-.1,-4.45,4.64),(2.50,.65,3.93),1270,False,True),
 ('02-journey',KEYS[2],(12.7,-3.2,4.3),(15.8,.48,3.74),820,False,True),
 ('03-before-discovery',KEYS[-1],(50.0,-4.1,5.52),(52.1,.66,3.17),690,False,True),
 ('04-discovery',KEYS[-1],(50.0,-4.1,5.21),(52.14,.66,2.91),665,True,False),
]
for name,p,xyz,aim,watts,open_exit,hanging in views:
    stage(p,xyz,aim,watts,open_exit,hanging)
    scene.render.filepath=str((OUTPUT if preview else RENDERS)/(name+'.jpg'))
    bpy.ops.render.render(write_still=True)

if preview:
    raise SystemExit

for name,p,xyz,aim,watts,open_exit,hanging in (views[0],views[-1]):
    stage(p,xyz,aim,watts,open_exit,hanging)
    camera_pose(p,True)
    scene.render.resolution_x,scene.render.resolution_y=660,1120
    scene.render.filepath=str(OUTPUT/(name+'-mobile.jpg'))
    bpy.ops.render.render(write_still=True)

scene.render.resolution_x,scene.render.resolution_y=1440,900
stage(*views[0][1:])
for a in [amber,filament]:
    a.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=2.7
scene.frame_end=241
for number,p in enumerate(KEYS):
    frame=1+round(p['at']*240)
    camera_pose(p)
    camera.keyframe_insert('location',frame=frame)
    camera.keyframe_insert('rotation_euler',frame=frame)
    lens.keyframe_insert('lens',frame=frame)
    scene.timeline_markers.new(['Entrance','Along the wall','The hands','The offer','The closed doors','The roost','Shadows','The exit'][number],frame=frame)
scene.frame_set(1)
scene.render.filepath='//renders/01-entrance.jpg'
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_perspective='CAMERA'
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'lighter-mural.blend'),compress=True)
bpy.ops.object.select_all(action='DESELECT')
for ob in scene.objects:
    if ob.type in ('MESH','EMPTY'):
        ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUTPUT/'mural-source.glb'),use_selection=True,export_yup=True,
    export_vertex_color='NAME',export_vertex_color_name='BaseIrradiance',export_all_vertex_colors=False,
    export_image_format='JPEG',export_jpeg_quality=89,export_apply=True,export_animations=False)
