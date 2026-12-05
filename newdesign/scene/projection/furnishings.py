"""Original compact screening-room furniture, modelled in metres for this camera."""
from math import atan2, cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Vector


def furnish(scene, seats, screen, target, material, destination: Path):
    architecture = bpy.data.collections.new("Screening room furniture")
    scene.collection.children.link(architecture)
    felt = material("Seat · slate blue upholstery", "526D80")
    piping = material("Seat · stitched seam", "6C8492")
    arm = material("Seat · satin arm pads", "43596A")
    steel = material("Seat · powder-coated steel", "465561")
    inset = material("Wall · acoustic fins", "CFDADF")
    frame = material("Screen · porcelain reveal", "D6E3E8")
    lens = material("Sconce · opal glass", "F6FAF8", .67)
    bezel = material("Sconce · brushed aluminium", "97AAB4")
    dark = material("Wall · shadow reveal", "B1C5CF")

    def move(obj):
        for old in list(obj.users_collection):
            old.objects.unlink(obj)
        architecture.objects.link(obj)

    def group(label, position, angle=0):
        node = bpy.data.objects.new(label, None)
        architecture.objects.link(node)
        node.location = position
        node.rotation_euler.z = angle
        return node

    def cushion(label, size, where, finish, radius, parent=None, tilt=0):
        bpy.ops.mesh.primitive_cube_add(size=1)
        obj = bpy.context.object
        obj.name = label
        move(obj)
        obj.dimensions = size
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bevel = obj.modifiers.new("Continuous molded edge", "BEVEL")
        bevel.width = radius
        bevel.segments = 2 if radius < .035 else 4
        bpy.ops.object.modifier_apply(modifier=bevel.name)
        weights = obj.modifiers.new("Smooth broad faces", "WEIGHTED_NORMAL")
        bpy.ops.object.modifier_apply(modifier=weights.name)
        obj.parent = parent
        obj.location = where
        obj.rotation_euler.x = tilt
        obj.data.materials.append(finish)
        return obj

    def seatback(label, width, thickness, height, where, finish, anchor):
        # A softly curved trapezoid, tapered toward the seat pan.
        outline = []
        for cx, cz, start in ((1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)):
            for step in range(6):
                angle = (start + step * 18) * pi / 180
                z = cz * (height/2-.135) + .135*sin(angle)
                x = (cx * (width/2-.135) + .135*cos(angle)) * (.94 + .12*z/height)
                outline.append((x,z))
        verts = [(x, y*thickness/2+.065*(2*x/width)**2, z) for y in (-1,1) for x,z in outline]
        count = len(outline)
        faces = [tuple(reversed(range(count))), tuple(range(count,2*count))]
        faces.extend((i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count))
        geo = bpy.data.meshes.new(label)
        geo.from_pydata(verts, [], faces)
        geo.update()
        obj = bpy.data.objects.new(label,geo)
        architecture.objects.link(obj)
        obj.parent, obj.location = anchor, where
        obj.rotation_euler.x = -.12
        geo.materials.append(finish)
        bpy.context.view_layer.objects.active = obj
        bevel = obj.modifiers.new("Padded edge", "BEVEL")
        bevel.width, bevel.segments = min(.036,thickness*.28), 3
        bpy.ops.object.modifier_apply(modifier=bevel.name)
        weights = obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
        bpy.ops.object.modifier_apply(modifier=weights.name)

    def chair(index, seat):
        x, y, _ = seat
        angle = -atan2(target.x - x, target.y - y)
        anchor = group("Cinema seat " + str(index), (x, y, 0), angle)
        cushion("Floor mount", (.46,.48,.055), (0,-.035,.031), steel, .025, anchor)
        cushion("Pedestal", (.18,.20,.36), (0,-.05,.22), steel, .065, anchor)
        cushion("Folded-pan housing", (.76,.57,.14), (0,-.015,.405), arm,.062,anchor)
        cushion("Seat cushion", (.78,.61,.17), (0,.055,.49), felt,.08,anchor,-.035)
        seatback("Curved back shell", .92,.145,.81,(0,-.30,.78), arm,anchor)
        seatback("Front upholstery", .86,.14,.73,(0,-.24,.81), felt,anchor)
        seatback("Rear upholstery", .85,.09,.74,(0,-.39,.81), felt,anchor)
        cushion("Backrest seam",(.62,.016,.021),(0,-.448,.98),piping,.007,anchor,-.125)
        for side in (-1, 1):
            x = side * .465
            cushion("Armrest support", (.07,.16,.33),(x,-.04,.54), steel,.032,anchor)
            cushion("Armrest pad", (.13,.61,.12),(x,-.055,.72), arm,.056,anchor)
            cushion("Armrest seam", (.062,.48,.015),(x,-.052,.78), piping,.007,anchor)
        return anchor

    for i, seat in enumerate(seats):
        chair(i + 1, seat)

    left, right, bottom, top, wall = screen
    for sign, x in ((-1,left), (1,right)):
        for i in range(7):
            cushion("Acoustic fin", (.034,.065,6.7), (x + sign*(.79+i*.125), wall-.014,3.35), inset,.013)
        lx = x + sign*1.20
        cushion("Wall lamp · bracket",(.22,.11,.64),(lx,wall-.09,3.38),bezel,.055)
        cushion("Wall lamp · diffusing lens",(.15,.105,.54),(lx,wall-.173,3.38),lens,.049)
    mid = (left+right)/2
    # Four small reveal strips surround the real wall on which the interface is projected.
    for x in (left-.023,right+.023):
        cushion("Screen reveal",(.045,.047,top-bottom+.088),(x,wall-.020,(top+bottom)/2),frame,.012)
    for z in (bottom-.024,top+.024):
        cushion("Screen reveal",(right-left,.047,.048),(mid,wall-.020,z),frame,.012)
    cushion("Baseboard · reveal",(38,.018,.025),(0,wall-.01,.13),dark,.005)
    cushion("Baseboard · lower return",(38,.047,.109),(0,wall-.021,.064),frame,.01)

    # Keep the authoring hierarchy editable. Export a single primitive per material.
    bpy.context.view_layer.update()
    originals = [obj for obj in architecture.objects if obj.type == "MESH"]
    copies = []
    for obj in originals:
        matrix = obj.matrix_world.copy()
        duplicate = obj.copy()
        duplicate.data = obj.data.copy()
        duplicate.parent = None
        scene.collection.objects.link(duplicate)
        duplicate.matrix_world = matrix
        copies.append(duplicate)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in copies:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = copies[0]
    bpy.ops.object.join()
    export = bpy.context.object
    export.name = "Screening room furniture"
    bpy.ops.export_scene.gltf(filepath=str(destination), export_format="GLB", use_selection=True,
        export_animations=False, export_yup=True, export_texcoords=False, export_cameras=False, export_lights=False)
    bpy.data.objects.remove(export, do_unlink=True)
