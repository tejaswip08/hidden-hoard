# Turns the AI-generated hero sculpt into the game's rigged, animated hero.
#
#   /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/prepare_hero.py [-- --preview out.png]
#
# Input:  art/reference/generated/hero_hunyuan_white.glb  (Hunyuan3D-2.1 shape from hero_front_1024.png)
#         art/reference/raw_{front,side,back}.png + figure_boxes.json (views from the character sheet)
# Output: public/models/adventurer.glb, art/adventurer_ai.blend
#
# Steps: drop the ground plane and specks -> stand the hero 1.04 units tall, feet at 0,
# facing -Y -> decimate for the web -> project the front/side/back reference views
# onto the mesh and bake them into one 1024 texture -> fit a 17-bone rig to the
# reference proportions and skin with automatic weights -> the same six clips as
# build_hero.py (Idle, Walk, Run, Search, Cheer, Sad) -> GLB.
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
REF = os.path.join(ROOT, 'art', 'reference')
ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
H = 1.04
TARGET_TRIS = 32000

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(REF, 'generated', 'hero_hunyuan_white.glb'))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
body = bpy.context.active_object
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# --- remove the ground plane (fused to the soles) and loose specks, keep the character
bm = bmesh.new()
bm.from_mesh(body.data)
zmin = min(v.co.z for v in bm.verts)
zmax = max(v.co.z for v in bm.verts)
hgt = zmax - zmin
# the base is a slab under the feet: keep only what lies inside the body's footprint (measured above the boots)
body_v = [v for v in bm.verts if v.co.z > zmin + hgt * 0.12]
fx0, fx1 = min(v.co.x for v in body_v), max(v.co.x for v in body_v)
fy0, fy1 = min(v.co.y for v in body_v), max(v.co.y for v in body_v)
pad = hgt * 0.02
low = [v for v in bm.verts if v.co.z < zmin + hgt * 0.12]
slab_top = zmin + hgt * 0.004
for v in low:  # slab thickness: highest vertex far outside the footprint
    if v.co.x < fx0 - pad or v.co.x > fx1 + pad or v.co.y < fy0 - pad or v.co.y > fy1 + pad:
        slab_top = max(slab_top, v.co.z)
print('slab top', round((slab_top - zmin) / hgt, 4))
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z <= slab_top + hgt * 0.002 or
                           v.co.x < fx0 - pad or v.co.x > fx1 + pad or v.co.y < fy0 - pad or v.co.y > fy1 + pad], context='VERTS')
bm.verts.ensure_lookup_table()
seen, islands = set(), []
for v in bm.verts:
    if v in seen:
        continue
    stack, isl = [v], []
    seen.add(v)
    while stack:
        a = stack.pop()
        isl.append(a)
        for e in a.link_edges:
            b = e.other_vert(a)
            if b not in seen:
                seen.add(b)
                stack.append(b)
    islands.append(isl)
kill = []
for isl in islands:
    zs = [v.co.z for v in isl]
    xs = [v.co.x for v in isl]
    flat_wide = (max(zs) - min(zs)) < 0.03 and (max(xs) - min(xs)) > 0.8
    if flat_wide or len(isl) < 200:
        kill.extend(isl)
bmesh.ops.delete(bm, geom=kill, context='VERTS')
print('islands', len(islands), 'removed verts', len(kill))
# --- stand it up: feet at 0, centred, H tall
mn = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
mx = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
k = H / (mx.z - mn.z)
for v in bm.verts:
    v.co = Vector(((v.co.x - (mn.x + mx.x) / 2) * k, (v.co.y - (mn.y + mx.y) / 2) * k, (v.co.z - mn.z) * k))
bm.to_mesh(body.data)
bm.free()
body.name = 'Adventurer'

# --- drop import leftovers, then decimate for the web
for o in [o for o in bpy.data.objects if o.type == 'EMPTY']:
    bpy.data.objects.remove(o)
# --- decimate for the web
tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
md = body.modifiers.new('dec', 'DECIMATE')
md.ratio = min(1.0, TARGET_TRIS / tris)
bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_apply(modifier='dec')
bpy.ops.object.shade_smooth()
print('tris', tris, '->', sum(len(p.vertices) - 2 for p in body.data.polygons))
bb = [body.matrix_world @ Vector(c) for c in body.bound_box]
X0, X1 = min(p.x for p in bb), max(p.x for p in bb)
Y0, Y1 = min(p.y for p in bb), max(p.y for p in bb)
Z0, Z1 = 0.0, H

# --- UVs
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
bpy.ops.object.mode_set(mode='OBJECT')

# --- projection material: three planar projections blended by normal
boxes = json.load(open(os.path.join(REF, 'figure_boxes.json')))
proj = bpy.data.materials.new('projection')
proj.use_nodes = True
nt = proj.node_tree
N = nt.nodes
L = nt.links
for n in list(N):
    N.remove(n)
out = N.new('ShaderNodeOutputMaterial')
emit = N.new('ShaderNodeEmission')
L.new(emit.outputs[0], out.inputs['Surface'])
tc = N.new('ShaderNodeTexCoord')
sep = N.new('ShaderNodeSeparateXYZ')
L.new(tc.outputs['Object'], sep.inputs[0])
geo = N.new('ShaderNodeNewGeometry')
nsep = N.new('ShaderNodeSeparateXYZ')
L.new(geo.outputs['Normal'], nsep.inputs[0])


def math_node(op, a, b=None, c=None):
    m = N.new('ShaderNodeMath')
    m.operation = op
    for i, x in enumerate((a, b, c)):
        if x is None:
            continue
        if isinstance(x, (int, float)):
            m.inputs[i].default_value = x
        else:
            L.new(x, m.inputs[i])
    return m.outputs[0]


def view(name, axis, flip):
    """planar projection of raw_<name>.png; axis 'X' or 'Y' maps to image u"""
    img = bpy.data.images.load(os.path.join(REF, f'raw_{name}.png'))
    W, Hh = img.size
    fx0, fy0, fx1, fy1 = boxes[name]
    lo, hi = (X0, X1) if axis == 'X' else (Y0, Y1)
    s = sep.outputs[axis]
    # u: model extent -> figure box in the image (flip for the back view)
    t = math_node('MULTIPLY_ADD', s, 1 / (hi - lo), -lo / (hi - lo))
    if flip:
        t = math_node('SUBTRACT', 1.0, t)
    u = math_node('MULTIPLY_ADD', t, (fx1 - fx0) / W, fx0 / W)
    # v: top of the head -> top of the figure box (image v runs bottom-up in Blender)
    tz = math_node('MULTIPLY_ADD', sep.outputs['Z'], -1 / (Z1 - Z0), Z1 / (Z1 - Z0))
    v = math_node('MULTIPLY_ADD', tz, -(fy1 - fy0) / Hh, 1 - fy0 / Hh)
    comb = N.new('ShaderNodeCombineXYZ')
    L.new(u, comb.inputs[0])
    L.new(v, comb.inputs[1])
    tex = N.new('ShaderNodeTexImage')
    tex.image = img
    tex.extension = 'EXTEND'
    tex.interpolation = 'Cubic'
    L.new(comb.outputs[0], tex.inputs['Vector'])
    return tex.outputs['Color']


cf = view('front', 'X', False)
cb = view('back', 'X', True)
cs = view('side', 'Y', False)
ny, nx, nz = nsep.outputs['Y'], nsep.outputs['X'], nsep.outputs['Z']
up = math_node('POWER', math_node('MAXIMUM', nz, 0.0), 2.0)
wf = math_node('ADD', math_node('POWER', math_node('MAXIMUM', math_node('MULTIPLY', ny, -1.0), 0.0), 2.0), math_node('MULTIPLY', up, 0.5))
wb = math_node('ADD', math_node('POWER', math_node('MAXIMUM', ny, 0.0), 2.0), math_node('MULTIPLY', up, 0.3))
ws = math_node('MULTIPLY', math_node('POWER', nx, 2.0), 0.85)
tot = math_node('ADD', math_node('ADD', wf, wb), math_node('ADD', ws, 0.0001))


def scaled(col, w):
    vm = N.new('ShaderNodeVectorMath')
    vm.operation = 'SCALE'
    L.new(col, vm.inputs[0])
    L.new(math_node('DIVIDE', w, tot), vm.inputs['Scale'])
    return vm.outputs[0]


acc = None
for col, w in ((cf, wf), (cb, wb), (cs, ws)):
    s = scaled(col, w)
    if acc is None:
        acc = s
    else:
        a = N.new('ShaderNodeVectorMath')
        a.operation = 'ADD'
        L.new(acc, a.inputs[0])
        L.new(s, a.inputs[1])
        acc = a.outputs[0]
bright = N.new('ShaderNodeVectorMath')
bright.operation = 'SCALE'
bright.inputs['Scale'].default_value = 1.12  # the sheet's moody lighting is darker than our sunny forest
L.new(acc, bright.inputs[0])
L.new(bright.outputs[0], emit.inputs['Color'])
bake_img = bpy.data.images.new('hero_albedo', 1024, 1024)
target = N.new('ShaderNodeTexImage')
target.image = bake_img
N.active = target
body.data.materials.clear()
body.data.materials.append(proj)

sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = 1
sc.cycles.device = 'CPU'
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.bake(type='EMIT', margin=6)
bake_img.filepath_raw = os.path.join(REF, 'generated', 'hero_albedo.png')
bake_img.file_format = 'PNG'
bake_img.save()
print('baked texture')

# --- final material
final = bpy.data.materials.new('hero')
final.use_nodes = True
p = final.node_tree.nodes['Principled BSDF']
p.inputs['Roughness'].default_value = 0.72
t = final.node_tree.nodes.new('ShaderNodeTexImage')
t.image = bake_img
final.node_tree.links.new(t.outputs['Color'], p.inputs['Base Color'])
body.data.materials.clear()
body.data.materials.append(final)

# --- rig fitted to the reference proportions (fractions of total height, from hero_front_1024.png)
arm = bpy.data.armatures.new('AdventurerRig')
rig = bpy.data.objects.new('AdventurerRig', arm)
sc.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
f = lambda x, y, z: (x * H, y * H, z * H)
B = {
    'root': (f(0, 0, 0), f(0, 0, 0.1), None),
    'hips': (f(0, 0, 0.45), f(0, 0, 0.52), 'root'),
    'spine': (f(0, 0, 0.52), f(0, 0, 0.6), 'hips'),
    'chest': (f(0, 0, 0.6), f(0, 0, 0.7), 'spine'),
    'head': (f(0, 0, 0.71), f(0, 0, 1.0), 'chest'),
}
for s_, k_ in (('L', 1), ('R', -1)):
    B.update({
        f'upperarm.{s_}': (f(0.125 * k_, 0, 0.64), f(0.165 * k_, 0, 0.53), 'chest'),
        f'forearm.{s_}': (f(0.165 * k_, 0, 0.53), f(0.185 * k_, -0.01, 0.445), f'upperarm.{s_}'),
        f'hand.{s_}': (f(0.185 * k_, -0.01, 0.445), f(0.19 * k_, -0.015, 0.39), f'forearm.{s_}'),
        f'thigh.{s_}': (f(0.075 * k_, 0, 0.45), f(0.08 * k_, 0, 0.215), 'hips'),
        f'shin.{s_}': (f(0.08 * k_, 0, 0.215), f(0.083 * k_, 0.005, 0.065), f'thigh.{s_}'),
        f'foot.{s_}': (f(0.083 * k_, 0.005, 0.065), f(0.083 * k_, -0.11, 0.02), f'shin.{s_}'),
    })
for n_, (h_, t_, par) in B.items():
    b = arm.edit_bones.new(n_)
    b.head, b.tail, b.roll = h_, t_, 0
    if par:
        b.parent = arm.edit_bones[par]
bpy.ops.object.mode_set(mode='OBJECT')
arm.edit_bones if False else None
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
weighted = sum(1 for v in body.data.vertices if v.groups)
print('auto weights: vertices weighted', weighted, 'of', len(body.data.vertices))
if weighted < len(body.data.vertices) * 0.98:
    # fallback: weight every vertex to its nearest bones (inverse distance to bone segments, top 3)
    for g in list(body.vertex_groups):
        body.vertex_groups.remove(g)
    segs = []
    for bn in arm.bones:
        if bn.name == 'root':
            continue
        segs.append((bn.name, rig.matrix_world @ bn.head_local, rig.matrix_world @ bn.tail_local))
    groups = {n: body.vertex_groups.new(name=n) for n, _, _ in segs}
    for v in body.data.vertices:
        co = body.matrix_world @ v.co
        ds = []
        for n, h, t in segs:
            ab = t - h
            u = max(0.0, min(1.0, (co - h).dot(ab) / ab.length_squared))
            ds.append((max((co - (h + ab * u)).length, 1e-4), n))
        ds.sort()
        top = ds[:3]
        ws = [1 / d ** 4 for d, _ in top]
        tot = sum(ws)
        for (d, n), w in zip(top, ws):
            groups[n].add([v.index], w / tot, 'REPLACE')
    print('fallback distance weights applied')

# --- animation: the same clips as the procedural hero (shared code from build_hero.py)
src = open(os.path.join(ROOT, 'tools', 'blender', 'build_hero.py')).read()
a = src.index('# ------------------------------------------------------------------ animation')
b = src.index('# ------------------------------------------------------------------ export')
exec(src[a:b], {'bpy': bpy, 'math': math, 'rig': rig, 'Vector': Vector})

# --- export
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', 'adventurer.glb'), export_format='GLB', use_selection=True,
                          export_apply=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_skins=True,
                          export_force_sampling=True, export_image_format='WEBP', export_image_quality=88)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art', 'adventurer_ai.blend'))

if '--preview' in ARGV:
    out_png = ARGV[ARGV.index('--preview') + 1]
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x = sc.render.resolution_y = 700
    w = bpy.data.worlds.new('W')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.16, 0.2, 0.15, 1)
    sc.world = w
    for nm, rot, e in (('Key', (0.9, 0.2, -0.6), 3.5), ('Fill', (1.1, 0, 2.6), 1.5)):
        l = bpy.data.objects.new(nm, bpy.data.lights.new(nm, 'SUN'))
        l.data.energy = e
        l.rotation_euler = rot
        sc.collection.objects.link(l)
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    cam.data.type = 'ORTHO'
    sc.collection.objects.link(cam)
    sc.camera = cam
    ad = rig.animation_data
    shots = [('front', 0, 1.2, 0.52, None, 1), ('three', 40, 1.2, 0.52, None, 1), ('back', 180, 1.2, 0.52, None, 1),
             ('face', 15, 0.42, 0.86, None, 1), ('walk', 90, 1.25, 0.52, 'Walk', 8), ('run', 90, 1.25, 0.52, 'Run', 5)]
    for nm, yaw, scale, z, track, frame in shots:
        for tr in ad.nla_tracks:
            tr.mute = tr.name != track
        ad.action = None
        sc.frame_set(frame)
        tY = math.radians(yaw)
        cam.location = (math.sin(tY) * 3, -math.cos(tY) * 3, z)
        cam.rotation_euler = (math.radians(90), 0, tY)
        cam.data.ortho_scale = scale
        sc.render.filepath = out_png.replace('.png', f'_{nm}.png')
        bpy.ops.render.render(write_still=True)
print('AI HERO OK')
