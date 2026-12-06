"""Prepare a Meshy model (CC BY 4.0, Meshy 6 Lite) for the game: centre, ground, scale, decimate, resize textures.

Front of Meshy image-to-3D models is Blender -Y, which becomes glTF/three.js +Z.

  Blender -b -P tools/blender/prepare_meshy_prop.py -- SRC OUT FIT SIZE TRIS
    FIT  'width'  -> SIZE metres across (buildings)
         'height' -> SIZE metres tall (characters)
    TRIS target triangle count

Used for the witch's hut and the witch (see world.ts buildWitch).
"""
import bpy, sys, os
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, FIT, SIZE, TRIS = argv[0], argv[1], argv[2], float(argv[3]), int(argv[4])
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
SRC, OUT = os.path.join(ROOT, SRC), os.path.join(ROOT, OUT)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
body = bpy.context.object
body.parent = None
for o in [o for o in bpy.context.scene.objects if o.type == 'EMPTY']: bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

me = body.data
co = np.empty(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
scale = SIZE / float(max(hi[0] - lo[0], hi[1] - lo[1]) if FIT == 'width' else hi[2] - lo[2])
co[:, 0] = (co[:, 0] - (lo[0] + hi[0]) / 2) * scale
co[:, 1] = (co[:, 1] - (lo[1] + hi[1]) / 2) * scale
co[:, 2] = (co[:, 2] - lo[2]) * scale
if FIT == 'width':
    co[co[:, 2] < 0.06, 2] = 0.0  # buildings: press the rounded base flat onto the ground
me.vertices.foreach_set('co', co.ravel()); me.update()

tris_before = sum(max(0, len(p.vertices) - 2) for p in me.polygons)
dec = body.modifiers.new('decimate', 'DECIMATE')
dec.ratio = min(1.0, TRIS / max(1, tris_before)); dec.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier=dec.name)
for image in bpy.data.images:
    if image.source == 'FILE' and max(image.size) > 1024: image.scale(1024, 1024)
    if image.source == 'FILE' and not image.packed_file:
        try: image.pack()
        except Exception as e: print('pack warning', image.name, e)

bpy.ops.object.select_all(action='DESELECT'); body.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_materials='EXPORT', export_texcoords=True, export_normals=True)
tris_after = sum(max(0, len(p.vertices) - 2) for p in me.polygons)
size = co.max(0) - co.min(0)
print('PREPARED', os.path.basename(OUT), 'tris', tris_before, '->', tris_after, 'size m (x, y, height)', [round(float(v), 2) for v in size])
