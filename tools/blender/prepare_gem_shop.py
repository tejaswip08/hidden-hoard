"""Prepare the supplied Meshy gem shop (CC BY 4.0, Meshy 6 Lite) for the game.

Same approach as prepare_house.py: import, join, ground, scale, decimate,
resize textures, export a local-origin GLB, then keep an editable copy in the
world .blend at its layout position.

Front (steps + red carpet) is Blender -Y, which becomes glTF/three.js +Z.
Also writes src/shared/gem_shop_meta.json: measured platform/step sizes and the
glow points (dome crystal + lanterns) that the game uses for halos/collision.
"""
import bpy, bmesh, math, os, json
import numpy as np
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
SOURCE = os.path.join(ROOT, 'art/reference/generated/gem_shop_meshy.glb')
BLEND = os.path.join(ROOT, 'art/hidden_hoard.blend')
OUTPUT = os.path.join(ROOT, 'public/models/gem_shop.glb')
META = os.path.join(ROOT, 'src/shared/gem_shop_meta.json')
TARGET_TRIS = 10000
WIDTH = 10.0

assert os.path.exists(SOURCE), SOURCE
bpy.ops.wm.open_mainfile(filepath=BLEND)

old = bpy.data.collections.get('Meshy Gem Shop')
if old:
    for obj in list(old.objects): bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.collections.remove(old)
collection = bpy.data.collections.new('Meshy Gem Shop')
bpy.context.scene.collection.children.link(collection)

before = set(bpy.context.scene.objects)
bpy.ops.import_scene.gltf(filepath=SOURCE)
imported = [o for o in bpy.context.scene.objects if o not in before and o.type == 'MESH']
assert imported, 'No gem shop mesh imported'
bpy.ops.object.select_all(action='DESELECT')
for obj in imported: obj.select_set(True)
bpy.context.view_layer.objects.active = imported[0]
if len(imported) > 1: bpy.ops.object.join()
body = bpy.context.object
body.name = 'Meshy Gem Shop Structure'
body.parent = None
for linked in list(body.users_collection):
    if linked != collection: linked.objects.unlink(body)
if body.name not in collection.objects: collection.objects.link(body)
for o in [o for o in bpy.context.scene.objects if o not in before and o.type == 'EMPTY']:
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# ---- centre, scale to WIDTH metres, ground at z=0, flatten the underside
me = body.data
co = np.empty(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
scale = WIDTH / float(max(hi[0] - lo[0], hi[1] - lo[1]))
co[:, 0] = (co[:, 0] - (lo[0] + hi[0]) / 2) * scale
co[:, 1] = (co[:, 1] - (lo[1] + hi[1]) / 2) * scale
co[:, 2] = (co[:, 2] - lo[2]) * scale
# the display base is slightly rounded underneath: press its lowest 6 cm flat onto z=0
flat = co[:, 2] < 0.06
co[flat, 2] = 0.0
me.vertices.foreach_set('co', co.ravel()); me.update()
height = float(co[:, 2].max())

# ---- measure the platform top: most common height of upward faces in the outer ring
bm = bmesh.new(); bm.from_mesh(me)
ring_z = {}
for f in bm.faces:
    c = f.calc_center_median()
    r = math.hypot(c.x, c.y)
    if f.normal.z > 0.9 and 3.6 < r < 4.7 and c.y > -3.2:  # side/back ring, away from the steps
        k = round(c.z, 2); ring_z[k] = ring_z.get(k, 0) + f.calc_area()
platform_top = max(ring_z, key=ring_z.get) if ring_z else 1.0
# steps: upward faces in front (-Y) between the rim and the platform
step_faces = [f.calc_center_median() for f in bm.faces if f.normal.z > 0.9 and f.calc_center_median().y < -3.0
              and abs(f.calc_center_median().x) < 2.5 and 0.05 < f.calc_center_median().z < platform_top - 0.03]
step_half = max([abs(c.x) for c in step_faces], default=1.6)
step_inner = max([c.y for c in step_faces], default=-3.3)  # (negative) where the steps meet the platform

# ---- glow points: crystal = top of the dome; lanterns measured from front/side renders
# of the scaled model (Blender x, y, z in metres): hanging lantern in the front arch and
# the small lantern at the front-left arch.
lanterns = [[0.0, -2.9, 3.16], [-2.35, -2.7, 3.03]]
top = co[co[:, 2] > height - 0.02].mean(0)
crystal = [round(float(top[0]), 2), round(float(top[1]), 2), round(height - 0.35, 2)]
bm.free()

# ---- decimate, keep UVs and textures
tris_before = sum(max(0, len(p.vertices) - 2) for p in me.polygons)
dec = body.modifiers.new('Game-ready 10k triangles', 'DECIMATE')
dec.ratio = min(1.0, TARGET_TRIS / max(1, tris_before)); dec.use_collapse_triangulate = True
bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_apply(modifier=dec.name)
me.name = 'Meshy gem shop optimized geometry'
for image in bpy.data.images:
    if image.source == 'FILE' and max(image.size) > 1024 and image.users and any(
            n.type == 'TEX_IMAGE' and n.image == image for m in me.materials if m and m.use_nodes for n in m.node_tree.nodes):
        image.scale(1024, 1024)
    if image.source == 'FILE' and not image.packed_file:
        try: image.pack()
        except Exception as e: print('image pack warning', image.name, e)
for mat in me.materials:
    if mat: mat.name = 'Meshy gem shop textured'

root = bpy.data.objects.new('MeshyGemShopRoot', None); collection.objects.link(root)
body.parent = root
bpy.ops.object.select_all(action='DESELECT')
root.select_set(True); body.select_set(True); bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=OUTPUT, export_format='GLB', use_selection=True, export_apply=True,
                          export_animations=False, export_yup=True, export_materials='EXPORT',
                          export_texcoords=True, export_normals=True, export_image_format='AUTO')

# meta in game space (three.js: x = Blender x, y = Blender z, z = -Blender y)
meta = {
    'width': WIDTH, 'height': round(height, 2), 'platformTop': round(float(platform_top), 2),
    'stepHalfWidth': round(float(step_half), 2), 'stepInner': round(float(-step_inner), 2), 'rimRadius': WIDTH / 2,
    'glow': {'crystal': [crystal[0], crystal[2], -crystal[1]], 'lanterns': [[l[0], l[2], -l[1]] for l in lanterns]},
}
json.dump(meta, open(META, 'w'), indent=2)

layout = json.load(open(os.path.join(ROOT, 'src/shared/layout.json')))
shop = layout.get('gemShop')
if shop:
    root.location = (shop['p'][0], -shop['p'][1], 0.0)  # game z -> Blender -y
    root.rotation_euler.z = shop['r']
root.name = 'Meshy Gem Shop — west meadow'
bpy.ops.wm.save_as_mainfile(filepath=BLEND)
tris_after = sum(max(0, len(p.vertices) - 2) for p in me.polygons)
print('GEMSHOP EXPORTED tris', tris_before, '->', tris_after, 'scale', round(scale, 3), json.dumps(meta))
