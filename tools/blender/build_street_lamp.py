"""Hidden Hoard street lamp: a storybook iron lamp post, ~3.4 m tall (hero is ~1.8 m).

Stone plinth -> fluted iron post with brass rings -> scrolled bracket collar -> four-sided lantern
with glass panes, a pyramid cap and a finial. Low-poly, flat colours to match the forest props.

Materials (the game looks them up by name):
  lamp_iron   dark painted iron
  lamp_brass  warm brass trim
  lamp_stone  mossy plinth stone
  lamp_glass  the panes: the game makes them glow at night (emissive), dim by day
The lantern centre (where the light sits) is at y = LIGHT_Y and is written as an empty 'lamp_light'.

Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/build_street_lamp.py
Out:  public/models/street_lamp.glb
"""
import bpy, math, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = os.path.join(ROOT, 'public/models/street_lamp.glb')
LIGHT_Y = 2.92

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def material(name, rgb, metal=0.0, rough=0.6):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    return m

IRON = material('lamp_iron', (0.035, 0.035, 0.045), 0.6, 0.45)
BRASS = material('lamp_brass', (0.62, 0.40, 0.12), 0.85, 0.3)
STONE = material('lamp_stone', (0.36, 0.34, 0.31), 0.0, 0.9)
GLASS = material('lamp_glass', (1.0, 0.82, 0.48), 0.0, 0.15)

parts = []
def add(obj, mat):
    obj.data.materials.append(mat)
    for p in obj.data.polygons: p.use_smooth = False
    parts.append(obj)
    return obj

def cyl(r1, r2, h, y, mat, verts=8, name='part'):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=h, location=(0, 0, y + h / 2))
    o = bpy.context.object; o.name = name
    return add(o, mat)

def box(sx, sy, sz, x, y, z, mat, name='box'):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    o = bpy.context.object; o.name = name; o.scale = (sx, sy, sz)
    return add(o, mat)

# --- plinth: two stepped octagonal stones
cyl(0.30, 0.27, 0.16, 0.0, STONE, 8, 'plinth_low')
cyl(0.22, 0.19, 0.20, 0.16, STONE, 8, 'plinth_high')
# --- post: flared foot, long tapered shaft, brass rings
cyl(0.13, 0.075, 0.30, 0.36, IRON, 8, 'post_foot')
cyl(0.062, 0.05, 2.05, 0.66, IRON, 8, 'post_shaft')
for y in (0.66, 1.15, 2.55):
    cyl(0.085, 0.085, 0.05, y, BRASS, 10, 'post_ring')
# collar under the lantern with four little scroll brackets
cyl(0.07, 0.13, 0.12, 2.66, IRON, 8, 'collar')
for a in range(4):
    ang = a * math.pi / 2 + math.pi / 4
    bpy.ops.mesh.primitive_torus_add(major_radius=0.07, minor_radius=0.014, major_segments=10, minor_segments=4,
                                     location=(math.cos(ang) * 0.12, math.sin(ang) * 0.12, 2.62), rotation=(math.pi / 2, 0, ang + math.pi / 2))
    add(bpy.context.object, IRON)

# --- lantern: base tray, four corner posts, glass panes, cap, finial
base_y, lan_h, half = 2.78, 0.30, 0.14
box(0.36, 0.36, 0.04, 0, 0, base_y, IRON, 'lantern_tray')
for sx in (-1, 1):
    for sy in (-1, 1):
        box(0.025, 0.025, lan_h, sx * half, sy * half, base_y + lan_h / 2 + 0.02, IRON, 'lantern_post')
# panes slightly inset so the iron frame reads around them
for (x, y, sx, sy) in ((half, 0, 0.012, 0.25), (-half, 0, 0.012, 0.25), (0, half, 0.25, 0.012), (0, -half, 0.25, 0.012)):
    box(sx, sy, lan_h - 0.04, x * 0.94, y * 0.94, base_y + lan_h / 2 + 0.02, GLASS, 'lamp_pane')
# warm inner bulb block so the glow has a core
box(0.14, 0.14, 0.18, 0, 0, base_y + lan_h / 2 + 0.02, GLASS, 'lamp_core')
box(0.36, 0.36, 0.035, 0, 0, base_y + lan_h + 0.04, BRASS, 'lantern_rim')
bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.27, radius2=0.03, depth=0.2, location=(0, 0, base_y + lan_h + 0.155), rotation=(0, 0, math.pi / 4))
add(bpy.context.object, IRON).name = 'lantern_cap'
bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=5, radius=0.045, location=(0, 0, base_y + lan_h + 0.29))
add(bpy.context.object, BRASS).name = 'finial'

# --- join everything into one mesh per material (fewer draw calls in the game)
by_mat = {}
for o in parts: by_mat.setdefault(o.data.materials[0].name, []).append(o)
root = bpy.data.objects.new('street_lamp', None); scene.collection.objects.link(root)
for name, objs in by_mat.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if len(objs) > 1: bpy.ops.object.join()
    j = bpy.context.object
    j.name = name.replace('lamp_', 'street_lamp_')
    j.parent = root

light = bpy.data.objects.new('lamp_light', None); light.location = (0, 0, LIGHT_Y); light.parent = root
scene.collection.objects.link(light)

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_materials='EXPORT')
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == 'MESH')
print('STREET LAMP EXPORTED', OUT, 'tris', tris, 'meshes', [o.name for o in scene.objects if o.type == 'MESH'])
