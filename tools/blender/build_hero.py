# Hidden Hoard hero: a stylised young adventurer (see the character reference).
#
#   /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/build_hero.py [-- --preview out.png]
#
# Writes public/models/adventurer.glb (rigged, 6 animations) and art/adventurer.blend.
# Faces -Y in Blender (+Z in the game), ~1.04 units tall; the game scales it.
# Parts are smooth (subdivided) shapes skinned to a 17-bone rig. Joints get
# filler spheres so limbs bend cleanly.
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
bpy.ops.wm.read_factory_settings(use_empty=True)
ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def srgb(h):
    c = [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


_m = {}


def mat(name, hexc, rough=0.7, metal=0.0, emit=None, sheen=0.0):
    if name in _m:
        return _m[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*srgb(hexc), 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if emit:
        p.inputs['Emission Color'].default_value = (*srgb(emit), 1)
        p.inputs['Emission Strength'].default_value = 4.0
    _m[name] = m
    return m


M = {
    'skin': mat('skin', 0xF3C6A0, 0.55), 'blush': mat('blush', 0xF2A08A, 0.6), 'hair': mat('hair', 0x5B3320, 0.55),
    'brow': mat('brow', 0x3E2214, 0.6), 'eyewhite': mat('eyewhite', 0xFDFBF7, 0.25), 'iris': mat('iris', 0x6B3F22, 0.2),
    'pupil': mat('pupil', 0x150C08, 0.15), 'shine': mat('shine', 0xFFFFFF, 0.1, emit=0xFFFFFF), 'mouth': mat('mouth', 0x7A3328, 0.5),
    'shirt': mat('shirt', 0xE9DDC6, 0.85), 'scarf': mat('scarf', 0xB8392C, 0.75), 'pants': mat('pants', 0x5C3923, 0.85),
    'pantsdark': mat('pantsdark', 0x4A2D1B, 0.85), 'boots': mat('boots', 0x734A2C, 0.5), 'sole': mat('sole', 0x3A2618, 0.7),
    'gloves': mat('gloves', 0x3A2A22, 0.6), 'leather': mat('leather', 0x4E321F, 0.55), 'pack': mat('pack', 0x7A5232, 0.7),
    'packdark': mat('packdark', 0x5E3E25, 0.7), 'roll': mat('roll', 0xBF9A62, 0.85), 'brass': mat('brass', 0xD6AA48, 0.3, 1.0),
    'iron': mat('iron', 0x3D3330, 0.45, 0.7), 'glow': mat('glow', 0xFFD98A, 0.3, emit=0xFFC24D), 'compass': mat('compassface', 0xF5ECD8, 0.4),
}

coll = bpy.data.collections.new('Adventurer')
bpy.context.scene.collection.children.link(coll)

# ------------------------------------------------------------------ rig
arm = bpy.data.armatures.new('AdventurerRig')
rig = bpy.data.objects.new('AdventurerRig', arm)
coll.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
B = {
    'root': ((0, 0, 0), (0, 0, 0.1), None),
    'hips': ((0, 0, 0.5), (0, 0, 0.56), 'root'),
    'spine': ((0, 0, 0.56), (0, 0, 0.64), 'hips'),
    'chest': ((0, 0, 0.64), (0, 0, 0.75), 'spine'),
    'head': ((0, 0, 0.765), (0, 0, 1.0), 'chest'),
}
for s, k in (('L', 1), ('R', -1)):
    B.update({
        f'upperarm.{s}': ((0.125 * k, 0, 0.72), (0.14 * k, 0, 0.6), 'chest'),
        f'forearm.{s}': ((0.14 * k, 0, 0.6), (0.148 * k, -0.005, 0.47), f'upperarm.{s}'),
        f'hand.{s}': ((0.148 * k, -0.005, 0.47), (0.15 * k, -0.01, 0.4), f'forearm.{s}'),
        f'thigh.{s}': ((0.062 * k, 0, 0.49), (0.064 * k, 0, 0.28), 'hips'),
        f'shin.{s}': ((0.064 * k, 0, 0.28), (0.064 * k, 0.005, 0.075), f'thigh.{s}'),
        f'foot.{s}': ((0.064 * k, 0.005, 0.075), (0.064 * k, -0.11, 0.025), f'shin.{s}'),
    })
for n, (h, t, p) in B.items():
    b = arm.edit_bones.new(n)
    b.head, b.tail, b.roll = h, t, 0
    if p:
        b.parent = arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')

# ------------------------------------------------------------------ modelling helpers
parts = []


def finish(ob, bone, material, subsurf=0, smooth=True):
    for c in ob.users_collection:
        c.objects.unlink(ob)
    coll.objects.link(ob)
    ob.data.materials.clear()
    ob.data.materials.append(M[material])
    bpy.context.view_layer.objects.active = ob
    if subsurf:
        md = ob.modifiers.new('sub', 'SUBSURF')
        md.levels = subsurf
        bpy.ops.object.modifier_apply(modifier='sub')
    if smooth:
        bpy.ops.object.shade_smooth()
    vg = ob.vertex_groups.new(name=bone)
    vg.add(list(range(len(ob.data.vertices))), 1.0, 'REPLACE')
    parts.append(ob)
    return ob


def box(bone, material, loc, size, rot=(0, 0, 0), subsurf=2, taper=None):
    """rounded box; size = full extents; taper scales the top face (x, y)"""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
    ob = bpy.context.active_object
    for v in ob.data.vertices:
        if taper and v.co.z > 0:
            v.co.x *= taper[0]
            v.co.y *= taper[1]
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    ob.rotation_euler = rot
    ob.location = loc
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # Beveled tailoring preserves the designed volume; subdivision of an
    # unsupported cube used to shrink garments and leave gaps at the waist.
    if subsurf:
        bevel = ob.modifiers.new('Tailored edges', 'BEVEL')
        bevel.width = min(size) * 0.2
        bevel.segments = 3
        bpy.ops.object.modifier_apply(modifier=bevel.name)
    return finish(ob, bone, material)


def ball(bone, material, loc, r, scale=(1, 1, 1), rot=(0, 0, 0), seg=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(8, seg // 2), radius=r, location=loc, rotation=rot, scale=scale)
    ob = bpy.context.active_object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return finish(ob, bone, material)


def tube(bone, material, a, b, r0, r1, seg=14, caps=True):
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r0, radius2=r1, depth=d.length, end_fill_type='NGON' if caps else 'NOTHING')
    ob = bpy.context.active_object
    ob.rotation_euler = d.normalized().to_track_quat('Z', 'Y').to_euler()
    ob.location = (a + b) / 2
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return finish(ob, bone, material)


def ring(bone, material, loc, R, r, rot=(0, 0, 0), scale=(1, 1, 1), seg=20):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=seg, minor_segments=8, location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.scale = scale
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return finish(ob, bone, material)


def lock(bone, base, direction, length, width, bend, twist=0.0):
    """a curved, tapered lock of hair: a 6-sided cone bent along 'bend'"""
    # Broad sculpted locks with a full middle and a gently hooked tapered tip.
    direction = Vector(direction).normalized()
    q = direction.to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(twist, 3, 'Z')
    verts, faces = [], []
    rings, sides = 8, 8
    for j in range(rings):
        t = j / (rings - 1)
        profile = max(0.015, (1 - t) ** 0.55 * (0.7 + math.sin(t * math.pi) * 0.8))
        for i in range(sides):
            a = i / sides * math.tau
            local = Vector((math.cos(a) * width * profile + bend[0] * t*t * length,
                            math.sin(a) * width * profile * 0.5 + bend[1] * t*t * length,
                            t * length))
            verts.append(Vector(base) + q @ local)
    for j in range(rings - 1):
        for i in range(sides):
            n = (i + 1) % sides
            faces.append((j*sides+i, j*sides+n, (j+1)*sides+n, (j+1)*sides+i))
    faces.append(tuple(reversed(range(sides))))
    faces.append(tuple((rings-1)*sides+i for i in range(sides)))
    me = bpy.data.meshes.new('Swept hair lock')
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new('Swept hair lock', me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    return finish(ob, bone, 'hair', subsurf=1)


# ------------------------------------------------------------------ head
HC = Vector((0, 0, 0.885))
bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=1, location=(0, 0, 0))
head = bpy.context.active_object
for v in head.data.vertices:  # soft jaw: narrower and slightly forward below the eyes
    z = v.co.z
    if z < 0:
        k = 1 - 0.22 * (-z) ** 1.5
        v.co.x *= k
        v.co.y = v.co.y * (1 - 0.08 * -z) - 0.06 * (-z) ** 2
    v.co.x *= 0.118
    v.co.y *= 0.112
    v.co.z *= 0.122
head.location = HC
bpy.ops.object.transform_apply(location=True)
finish(head, 'head', 'skin')

for k in (1, -1):
    ball('head', 'skin', (0.112 * k, 0.005, 0.875), 0.026, scale=(0.55, 1, 1.2))          # ears
    ball('head', 'blush', (0.068 * k, -0.092, 0.852), 0.018, scale=(1.2, 0.35, 0.7))      # cheeks
    ex = 0.043 * k
    ball('head', 'eyewhite', (ex, -0.097, 0.888), 0.029, scale=(0.82, 0.42, 1.12))        # eye
    ball('head', 'iris', (ex - 0.002 * k, -0.105, 0.885), 0.021, scale=(0.85, 0.38, 1.1))
    ball('head', 'pupil', (ex - 0.002 * k, -0.11, 0.884), 0.0115, scale=(0.9, 0.4, 1.1))
    ball('head', 'shine', (ex + 0.008, -0.113, 0.896), 0.0055, scale=(1, 0.4, 1), seg=10)
    ball('head', 'shine', (ex - 0.007, -0.112, 0.876), 0.003, scale=(1, 0.4, 1), seg=8)
    # thick, slightly arched brows
    box('head', 'brow', (0.046 * k, -0.104, 0.932), (0.044, 0.012, 0.011), rot=(0.25, -0.14 * k, 0.1 * k), subsurf=2)
ball('head', 'skin', (0, -0.115, 0.862), 0.012, scale=(1, 0.9, 0.9))                       # nose
# smile: lower half of a thin torus
bpy.ops.mesh.primitive_torus_add(major_radius=0.02, minor_radius=0.0042, major_segments=20, minor_segments=6,
                                 location=(0, 0, 0), rotation=(math.pi / 2, 0, 0))
sm = bpy.context.active_object
bm = bmesh.new()
bm.from_mesh(sm.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > -0.006], context='VERTS')
bm.to_mesh(sm.data)
bm.free()
sm.location = (0, -0.106, 0.846)
sm.rotation_euler = (0.25, 0, 0)
bpy.ops.object.transform_apply(location=True, rotation=True)
finish(sm, 'head', 'mouth')

# hair: a cap on the top/back of the skull (face left clear), then broad swept clumps
bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=1)
cap = bpy.context.active_object
bm = bmesh.new()
bm.from_mesh(cap.data)
def cut(v):
    front = -v.co.y  # 1 at the face
    limit = 0.45 + 0.25 * max(0.0, front) if front > 0 else -0.05 - 0.45 * min(1.0, -front)
    return v.co.z < limit
bmesh.ops.delete(bm, geom=[v for v in bm.verts if cut(v)], context='VERTS')
for v in bm.verts:
    v.co.x *= 0.124
    v.co.y = v.co.y * 0.118 + 0.006
    v.co.z = v.co.z * 0.128 + 0.008
bm.to_mesh(cap.data)
bm.free()
cap.location = HC
bpy.ops.object.transform_apply(location=True)
finish(cap, 'head', 'hair')

rnd = random.Random(5)
# volume: clumps lying along the scalp, rising up and back with curled tips
for i in range(18):
    a = i / 18 * math.tau
    out = Vector((math.cos(a), math.sin(a) * 0.9 + 0.25, 0)).normalized()
    if out.y < -0.55:
        continue
    base = HC + Vector((out.x * 0.07, out.y * 0.07 + 0.01, 0.085 + rnd.uniform(-0.01, 0.015)))
    d = out * 0.75 + Vector((0, 0.15, 0.75 + rnd.uniform(-0.15, 0.2)))
    lock('head', base, d, rnd.uniform(0.07, 0.095), rnd.uniform(0.042, 0.052), (out.x * 0.5, out.y * 0.5 + 0.2, 0), twist=rnd.uniform(-0.5, 0.5))
# Overlapping swept crown locks cover the scalp and establish an asymmetric silhouette.
for x in (-0.075, -0.035, 0.005, 0.045):
    lock('head', HC + Vector((x, -0.015, 0.11)), (0.7, 0.15, 0.4), 0.115, 0.055, (0.1, 0.45, 0), twist=-0.25)
# lower back/side layer hanging down over the nape
for i in range(9):
    a = math.pi * (0.05 + 0.9 * i / 8)
    out = Vector((math.cos(a), math.sin(a), 0))
    base = HC + Vector((out.x * 0.1, out.y * 0.1 + 0.01, 0.02))
    lock('head', base, out * 0.5 + Vector((0, 0.1, -0.6)), 0.07, 0.042, (out.x * 0.3, out.y * 0.4, 0), twist=rnd.uniform(-0.4, 0.4))
# a few messy tufts on top
for x, y, tx in ((-0.03, -0.01, -0.5), (0.025, 0.01, 0.4), (0.0, -0.035, 0.0)):
    lock('head', HC + Vector((x, y, 0.11)), (tx * 0.6, -0.1, 1), 0.065, 0.04, (tx, 0.5, 0), twist=tx)
# fringe: wide clumps sweeping across the forehead to his left, tips flicking out
for x, sweep in ((-0.075, -0.3), (-0.04, 0.0), (-0.002, 0.25), (0.036, 0.45), (0.072, 0.6), (0.1, 0.7)):
    lock('head', HC + Vector((x, -0.075, 0.085)), (sweep * 0.5, -0.75, -0.65), 0.075, 0.042, (sweep * 0.8, -0.2, 0.0), twist=sweep * 0.6)
for k in (1, -1):  # sideburns
    lock('head', HC + Vector((0.105 * k, -0.035, 0.035)), (0.2 * k, -0.15, -1), 0.055, 0.026, (0, -0.1, 0))

# ------------------------------------------------------------------ body
tube('chest', 'skin', (0, 0, 0.74), (0, 0, 0.8), 0.032, 0.03)                           # neck
box('chest', 'shirt', (0, 0, 0.685), (0.24, 0.155, 0.15), taper=(1.05, 0.95), subsurf=2)  # chest
box('spine', 'shirt', (0, 0, 0.585), (0.215, 0.145, 0.13), taper=(1.1, 1.05), subsurf=2)    # belly
box('spine', 'shirt', (0, -0.005, 0.53), (0.22, 0.15, 0.05), subsurf=2)                   # shirt tail over the belt
ball('chest', 'shirt', (0, -0.07, 0.735), 0.04, scale=(1.6, 0.6, 0.5))                    # collar
box('hips', 'leather', (0, 0, 0.505), (0.225, 0.152, 0.035), subsurf=1)                    # belt
box('hips', 'brass', (0, -0.078, 0.505), (0.04, 0.012, 0.03), subsurf=1)                   # buckle
box('hips', 'leather', (0.105, -0.03, 0.48), (0.05, 0.035, 0.06), subsurf=2)               # belt pouch
ball('hips', 'brass', (0.105, -0.05, 0.495), 0.006)
box('hips', 'pants', (0, 0, 0.475), (0.2, 0.135, 0.06), subsurf=2)                         # seat
# strap across the chest (bag strap)
box('chest', 'leather', (0.0, -0.077, 0.64), (0.028, 0.012, 0.25), rot=(0, 0.72, 0), subsurf=1)
box('chest', 'leather', (0.0, 0.077, 0.64), (0.028, 0.012, 0.25), rot=(0, -0.72, 0), subsurf=1)
# compass clipped to the strap
bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.024, depth=0.01, location=(-0.04, -0.086, 0.6), rotation=(math.pi / 2, 0, 0))
finish(bpy.context.active_object, 'chest', 'brass')
bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.018, depth=0.004, location=(-0.04, -0.092, 0.6), rotation=(math.pi / 2, 0, 0))
finish(bpy.context.active_object, 'chest', 'compass')
box('chest', 'scarf', (-0.04, -0.094, 0.603), (0.003, 0.002, 0.024), rot=(0, 0.6, 0), subsurf=0)
# scarf: wrap, knot and two tails
ring('chest', 'scarf', (0, -0.006, 0.765), 0.055, 0.026, scale=(1.15, 1.0, 0.85))
ball('chest', 'scarf', (0.02, -0.075, 0.745), 0.026, scale=(1.1, 0.8, 1))
box('chest', 'scarf', (0.035, -0.088, 0.69), (0.04, 0.015, 0.09), rot=(-0.15, 0.25, 0.1), subsurf=2, taper=(1.2, 1))
box('chest', 'scarf', (0.005, -0.085, 0.7), (0.035, 0.014, 0.07), rot=(-0.12, -0.3, -0.1), subsurf=2, taper=(1.2, 1))

for s, k in (('L', 1), ('R', -1)):
    # arms: rolled sleeve, bare forearm, fingerless glove
    ball(f'upperarm.{s}', 'shirt', (0.125 * k, 0, 0.71), 0.048, scale=(1, 1, 1.1))
    tube(f'upperarm.{s}', 'shirt', (0.13 * k, 0, 0.71), (0.139 * k, 0, 0.625), 0.042, 0.038)
    ring(f'upperarm.{s}', 'shirt', (0.139 * k, 0, 0.628), 0.036, 0.011, rot=(0, 0.1 * k, 0))
    tube(f'upperarm.{s}', 'skin', (0.139 * k, 0, 0.63), (0.14 * k, 0, 0.6), 0.028, 0.027)
    ball(f'forearm.{s}', 'skin', (0.14 * k, 0, 0.6), 0.028)                                   # elbow
    tube(f'forearm.{s}', 'skin', (0.14 * k, 0, 0.6), (0.147 * k, -0.004, 0.5), 0.028, 0.024)
    tube(f'forearm.{s}', 'gloves', (0.146 * k, -0.004, 0.515), (0.148 * k, -0.005, 0.47), 0.031, 0.031)
    ring(f'forearm.{s}', 'leather', (0.146 * k, -0.004, 0.512), 0.031, 0.006)
    ball(f'hand.{s}', 'gloves', (0.149 * k, -0.008, 0.442), 0.033, scale=(0.75, 1.0, 1.15))  # palm
    ball(f'hand.{s}', 'skin', (0.149 * k, -0.012, 0.408), 0.022, scale=(0.75, 1.05, 0.8))    # fingertips
    ball(f'hand.{s}', 'gloves', (0.13 * k, -0.03, 0.445), 0.012, scale=(1, 1, 1.6), rot=(0, 0.5 * k, 0))  # thumb
    # legs: cargo trousers, knee, boots
    ball(f'thigh.{s}', 'pants', (0.062 * k, 0, 0.48), 0.06)
    tube(f'thigh.{s}', 'pants', (0.062 * k, 0, 0.48), (0.064 * k, 0, 0.29), 0.06, 0.05)
    box(f'thigh.{s}', 'pantsdark', (0.117 * k, 0, 0.37), (0.022, 0.07, 0.08), subsurf=2)    # cargo pocket
    box(f'thigh.{s}', 'pants', (0.121 * k, 0, 0.405), (0.024, 0.074, 0.02), subsurf=1)    # pocket flap
    ball(f'shin.{s}', 'pants', (0.064 * k, 0, 0.28), 0.05)                                    # knee
    tube(f'shin.{s}', 'pants', (0.064 * k, 0, 0.28), (0.064 * k, 0.003, 0.15), 0.05, 0.047)
    tube(f'shin.{s}', 'boots', (0.064 * k, 0.003, 0.165), (0.064 * k, 0.005, 0.06), 0.048, 0.05)
    ring(f'shin.{s}', 'boots', (0.064 * k, 0.003, 0.163), 0.052, 0.012)                       # folded cuff
    for z in (0.09, 0.12, 0.145):
        box(f'shin.{s}', 'sole', (0.064 * k, -0.047, z), (0.03, 0.006, 0.005), subsurf=0)    # laces
    box(f'foot.{s}', 'boots', (0.064 * k, -0.035, 0.04), (0.098, 0.185, 0.07), taper=(0.9, 0.75), subsurf=2)
    box(f'foot.{s}', 'sole', (0.064 * k, -0.035, 0.008), (0.104, 0.195, 0.018), subsurf=1)

# ------------------------------------------------------------------ backpack and gear
box('chest', 'pack', (0, 0.135, 0.635), (0.22, 0.11, 0.22), subsurf=2, taper=(0.92, 0.9))
box('chest', 'packdark', (0, 0.135, 0.73), (0.225, 0.118, 0.06), subsurf=2)                 # flap
box('chest', 'pack', (0, 0.198, 0.6), (0.15, 0.04, 0.11), subsurf=2)                       # front pocket
for x in (-0.05, 0.05):
    box('chest', 'leather', (x, 0.205, 0.66), (0.018, 0.01, 0.14), subsurf=1)               # flap straps
    ball('chest', 'brass', (x, 0.212, 0.605), 0.008)
for k in (1, -1):  # shoulder straps
    box('chest', 'leather', (0.075 * k, -0.074, 0.675), (0.028, 0.012, 0.13), rot=(0.05, 0, 0), subsurf=1)
    box('chest', 'leather', (0.075 * k, 0.0, 0.752), (0.028, 0.13, 0.014), subsurf=1)
# bedroll on top
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.056, depth=0.3, location=(0, 0.125, 0.8), rotation=(0, math.pi / 2, 0))
finish(bpy.context.active_object, 'chest', 'roll')
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.03, depth=0.302, location=(0, 0.125, 0.8), rotation=(0, math.pi / 2, 0))
finish(bpy.context.active_object, 'chest', 'packdark')
for x in (-0.09, 0.09):
    ring('chest', 'leather', (x, 0.125, 0.8), 0.058, 0.007, rot=(0, math.pi / 2, 0))
# lantern hanging from the pack's left side
LX, LY, LZ = -0.13, 0.15, 0.6
ring('chest', 'iron', (LX, LY, LZ + 0.065), 0.016, 0.004, rot=(math.pi / 2, 0, 0))
bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.03, radius2=0.012, depth=0.022, location=(LX, LY, LZ + 0.042))
finish(bpy.context.active_object, 'chest', 'iron', smooth=False)
bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.023, depth=0.05, location=(LX, LY, LZ))
finish(bpy.context.active_object, 'chest', 'glow')
for a in range(4):
    ang = a * math.pi / 2 + math.pi / 4
    tube('chest', 'iron', (LX + math.cos(ang) * 0.024, LY + math.sin(ang) * 0.024, LZ - 0.026),
         (LX + math.cos(ang) * 0.024, LY + math.sin(ang) * 0.024, LZ + 0.03), 0.004, 0.004, seg=5)
bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.028, depth=0.012, location=(LX, LY, LZ - 0.03))
finish(bpy.context.active_object, 'chest', 'iron', smooth=False)

# ------------------------------------------------------------------ join + skin
bpy.ops.object.select_all(action='DESELECT')
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.active_object
body.name = 'Adventurer'
md = body.modifiers.new('Armature', 'ARMATURE')
md.object = rig
body.parent = rig
print('hero triangles', sum(len(p.vertices) - 2 for p in body.data.polygons))

# ------------------------------------------------------------------ animation
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='POSE')
pbs = rig.pose.bones
for pb in pbs:
    pb.rotation_mode = 'XYZ'


def tail_after(pb, axis, ang):
    e = [0, 0, 0]
    e[axis] = ang
    pb.rotation_euler = e
    bpy.context.view_layer.update()
    t = (rig.matrix_world @ pb.tail).copy()
    pb.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    return t


SF, SO, ST = {}, {}, {}
for pb in pbs:
    rest = (rig.matrix_world @ pb.tail).copy()
    SF[pb.name] = -1 if tail_after(pb, 0, 0.3).y > rest.y else 1             # +forward swings toward -Y
    side = 1 if pb.name.endswith('.L') else -1
    SO[pb.name] = 1 if (tail_after(pb, 2, 0.3).x - rest.x) * side > 0 else -1  # +out raises sideways
    ST[pb.name] = 1


def pose(d, up=0.0, sway=0.0):
    """d: bone -> (forward, twist, out)"""
    for pb in pbs:
        f, tw, o = d.get(pb.name, (0, 0, 0))
        pb.rotation_euler = (f * SF[pb.name], tw, o * SO[pb.name])
        pb.location = (0, 0, 0)
    pbs['hips'].location = (sway, up, 0)


ad = rig.animation_data_create()


def clip(name, frames, fn, step=1):
    act = bpy.data.actions.new(name)
    ad.action = act
    for f in list(range(0, frames, step)) + [frames]:
        d, up, sway = fn(f / frames * math.tau, f / frames)
        pose(d, up, sway)
        for pb in pbs:
            pb.keyframe_insert('rotation_euler', frame=f + 1)
            pb.keyframe_insert('location', frame=f + 1)
    tr = ad.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, 1, act)
    ad.action = None


S, C = math.sin, math.cos


def idle(p, t):
    b = S(p)
    look = S(p * 1) * 0.12  # a slow glance around
    return ({
        'spine': (0.02 * b, 0.03 * S(p + 1), 0), 'chest': (-0.03 * b, 0, 0), 'head': (0.03 * b, look, 0.02 * S(p * 2)),
        'upperarm.L': (0.05 + 0.03 * b, 0, 0.1), 'upperarm.R': (0.05 + 0.03 * b, 0, 0.1),
        'forearm.L': (0.22, 0, 0), 'forearm.R': (0.22, 0, 0), 'hand.L': (0.1, 0, 0), 'hand.R': (0.1, 0, 0),
        'thigh.L': (0.02, 0, 0.03), 'thigh.R': (0.02, 0, 0.03), 'shin.L': (-0.04, 0, 0), 'shin.R': (-0.04, 0, 0),
    }, 0.004 * (1 + b), 0.0)


def gait(stride, arm, knee, lean, bob, elbow, sway, twist):
    def fn(p, t):
        s, c = S(p), C(p)
        # passing knee lift: each leg bends most while it swings forward
        kl = max(0.0, S(p + 1.3)) ** 1.4 * knee + 0.08
        kr = max(0.0, S(p + math.pi + 1.3)) ** 1.4 * knee + 0.08
        # foot: toe up at heel strike, push-off at the back
        fl = 0.25 * max(0, s) - 0.3 * max(0, -S(p - 0.6))
        fr = 0.25 * max(0, -s) - 0.3 * max(0, S(p - 0.6))
        return ({
            'thigh.L': (stride * s, 0, 0.02), 'thigh.R': (-stride * s, 0, 0.02),
            'shin.L': (-kl, 0, 0), 'shin.R': (-kr, 0, 0), 'foot.L': (-fl, 0, 0), 'foot.R': (-fr, 0, 0),
            'upperarm.L': (-arm * s + 0.05, 0, 0.12), 'upperarm.R': (arm * s + 0.05, 0, 0.12),
            'forearm.L': (elbow + 0.25 * max(0, -s) * arm, 0, 0), 'forearm.R': (elbow + 0.25 * max(0, s) * arm, 0, 0),
            'hips': (0, twist * s, 0.04 * c * sway * 10),
            'spine': (lean, -twist * 0.6 * s, 0), 'chest': (lean * 0.4, -twist * 0.8 * s, 0),
            'head': (-lean * 0.9 + 0.02 * abs(c), twist * 0.9 * s, 0),
        }, bob * (abs(C(p)) - 0.5) * 2, sway * c)
    return fn


def search(p, t):
    dig = S(p * 2)
    return ({
        'thigh.L': (1.25, 0, 0.12), 'thigh.R': (0.5, 0, 0.12), 'shin.L': (-1.6, 0, 0), 'shin.R': (-1.9, 0, 0),
        'foot.L': (0.4, 0, 0), 'foot.R': (1.1, 0, 0),
        'spine': (0.5, 0.1 * S(p), 0), 'chest': (0.3, 0, 0), 'head': (0.05 + 0.1 * S(p), 0.25 * S(p), 0),
        'upperarm.L': (1.15 + 0.4 * dig, 0, 0.15), 'upperarm.R': (1.15 - 0.4 * dig, 0, 0.15),
        'forearm.L': (0.6 + 0.4 * dig, 0, 0), 'forearm.R': (0.6 - 0.4 * dig, 0, 0),
    }, -0.16, 0.0)


def cheer(p, t):
    j = max(0.0, S(t * math.tau * 2)) ** 0.8
    w = S(p * 4)
    return ({
        'upperarm.L': (0.3, 0, 2.7 + 0.15 * w), 'upperarm.R': (0.6, 0, 1.0), 'forearm.L': (0.2, 0, 0), 'forearm.R': (1.6, 0, 0),
        'head': (-0.3, 0.1 * w, 0), 'spine': (-0.15, 0, 0), 'chest': (-0.1, 0, 0),
        'thigh.L': (0.5 * j, 0, 0.05), 'thigh.R': (0.15 * j, 0, 0.05), 'shin.L': (-0.9 * j, 0, 0), 'shin.R': (-0.4 * j, 0, 0),
    }, 0.14 * j, 0.0)


def sad(p, t):
    return ({
        'head': (0.5, 0.06 * S(p), 0), 'spine': (0.22, 0, 0), 'chest': (0.15, 0, 0),
        'upperarm.L': (0.02, 0, 0.02), 'upperarm.R': (0.02, 0, 0.02), 'forearm.L': (0.08, 0, 0), 'forearm.R': (0.08, 0, 0),
        'thigh.L': (0.03, 0, 0), 'thigh.R': (0.03, 0, 0), 'shin.L': (-0.06, 0, 0), 'shin.R': (-0.06, 0, 0),
    }, -0.012 + 0.004 * S(p), 0.0)


clip('Idle', 72, idle, step=2)
clip('Walk', 28, gait(0.5, 0.42, 0.95, 0.05, 0.018, 0.3, 0.008, 0.12))
clip('Run', 18, gait(0.85, 0.95, 1.5, 0.24, 0.04, 1.35, 0.006, 0.2))
clip('Search', 32, search, step=2)
clip('Cheer', 32, cheer)
clip('Sad', 40, sad, step=2)
pose({})
bpy.ops.object.mode_set(mode='OBJECT')

# ------------------------------------------------------------------ export
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', 'adventurer.glb'), export_format='GLB', use_selection=True,
                          export_apply=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_skins=True,
                          export_force_sampling=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art', 'adventurer.blend'))

if '--preview' in ARGV:
    out = ARGV[ARGV.index('--preview') + 1]
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = 900, 900
    w = bpy.data.worlds.new('W')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (*srgb(0x2A3050), 1)
    sc.world = w
    for name, rot, e in (('Key', (0.9, 0.2, -0.6), 4.0), ('Rim', (1.1, 0, 2.6), 2.0)):
        l = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
        l.data.energy = e
        l.rotation_euler = rot
        sc.collection.objects.link(l)
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    cam.data.type = 'ORTHO'
    sc.collection.objects.link(cam)
    sc.camera = cam
    for tr in ad.nla_tracks:
        tr.mute = True
    shots = [('front', (0, -3, 0.55), (math.radians(90), 0, 0), 1.15, None, 1),
             ('three', (2.0, -2.2, 0.75), (math.radians(84), 0, math.radians(42)), 1.15, None, 1),
             ('back', (0.6, 3, 0.6), (math.radians(88), 0, math.radians(170)), 1.15, None, 1),
             ('face', (0.35, -2, 0.9), (math.radians(90), 0, math.radians(10)), 0.42, None, 1),
             ('walk', (2.6, -0.4, 0.55), (math.radians(90), 0, math.radians(82)), 1.2, 'Walk', 8),
             ('run', (2.6, -0.4, 0.55), (math.radians(90), 0, math.radians(82)), 1.2, 'Run', 5)]
    for name, loc, rot, scale, track, frame in shots:
        for tr in ad.nla_tracks:
            tr.mute = tr.name != track
        sc.frame_set(frame)
        cam.location = loc
        cam.rotation_euler = rot
        cam.data.ortho_scale = scale
        sc.render.filepath = out.replace('.png', f'_{name}.png')
        bpy.ops.render.render(write_still=True)
print('HERO OK')
