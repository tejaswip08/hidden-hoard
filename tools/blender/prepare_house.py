"""Prepare the supplied Meshy cottage, retain the editable world scene, and export it."""
import bpy, bmesh, math, os, json
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
SOURCE = os.path.join(ROOT, 'art/reference/generated/house_meshy.glb')
BLEND = os.path.join(ROOT, 'art/hidden_hoard.blend')
OUTPUT = os.path.join(ROOT, 'public/models/house.glb')
TARGET_TRIS = 8000
HOUSE = {'x': 44.0, 'y': 36.5, 'yaw': math.pi, 'width': 8.0, 'depth': 8.0}

assert os.path.exists(SOURCE), SOURCE
bpy.ops.wm.open_mainfile(filepath=BLEND)

# Keep the source scene intact and replace only this script's own generated collection.
old = bpy.data.collections.get('Meshy House')
if old:
    for obj in list(old.objects): bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.collections.remove(old)
collection = bpy.data.collections.new('Meshy House')
bpy.context.scene.collection.children.link(collection)
active_collection = bpy.context.view_layer.layer_collection.children.get(collection.name)
if active_collection: bpy.context.view_layer.active_layer_collection = active_collection

before = set(bpy.context.scene.objects)
bpy.ops.import_scene.gltf(filepath=SOURCE)
imported = [o for o in bpy.context.scene.objects if o not in before and o.type == 'MESH']
assert imported, 'No house mesh imported'
bpy.ops.object.select_all(action='DESELECT')
for obj in imported: obj.select_set(True)
bpy.context.view_layer.objects.active = imported[0]
if len(imported) > 1: bpy.ops.object.join()
body = bpy.context.object
body.name = 'Meshy House Structure'
body.parent = None
for linked in list(body.users_collection):
    if linked != collection: linked.objects.unlink(body)
if body.name not in collection.objects: collection.objects.link(body)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# Remove the complete low circular display island. The source wall/foundation
# starts just above this cut, so the cottage now grounds onto the real terrain.
bm = bmesh.new(); bm.from_mesh(body.data); bm.faces.ensure_lookup_table()
base_cut_z = -0.49
remove = [face for face in bm.faces if any(v.co.z < base_cut_z for v in face.verts)]
if remove: bmesh.ops.delete(bm, geom=remove, context='FACES_ONLY')
loose_edges = [edge for edge in bm.edges if not edge.link_faces]
if loose_edges: bmesh.ops.delete(bm, geom=loose_edges, context='EDGES')
loose_verts = [vert for vert in bm.verts if not vert.link_edges]
if loose_verts: bmesh.ops.delete(bm, geom=loose_verts, context='VERTS')
lo = Vector(tuple(min(v.co[i] for v in bm.verts) for i in range(3)))
hi = Vector(tuple(max(v.co[i] for v in bm.verts) for i in range(3)))
span = hi - lo
assert span.x > 1.0 and span.z > 0.8, f'Unexpected cleaned bounds: {tuple(span)}'
scale = HOUSE['width'] / span.x
center_x = (lo.x + hi.x) * 0.5
center_y = (lo.y + hi.y) * 0.5
floor_z = lo.z
for v in bm.verts:
    v.co.x = (v.co.x - center_x) * scale
    v.co.y = (v.co.y - center_y) * scale
    v.co.z = (v.co.z - floor_z) * scale
bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.is_valid], context='EDGES')
bm.to_mesh(body.data); bm.free(); body.data.update()

# Reduce the dense scan mesh but keep the authored UVs and the packed Meshy maps.
tris_before = sum(max(0, len(p.vertices) - 2) for p in body.data.polygons)
dec = body.modifiers.new('Game-ready 8k triangles', 'DECIMATE')
dec.ratio = min(1.0, TARGET_TRIS / max(1, tris_before))
dec.use_collapse_triangulate = True
bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_apply(modifier=dec.name)
body.data.name = 'Meshy cottage optimized geometry'

# Resize all source material maps together (albedo, roughness/occlusion, normal).
for image in bpy.data.images:
    if image.source == 'FILE' and max(image.size) > 1024:
        ratio = 1024 / max(image.size)
        image.scale(max(1, round(image.size[0] * ratio)), max(1, round(image.size[1] * ratio)))
    if image.source == 'FILE' and not image.packed_file:
        try: image.pack()
        except Exception as e: print('image pack warning', image.name, e)

for mat in body.data.materials:
    if not mat or not mat.use_nodes: continue
    mat.name = 'Meshy cottage textured'

# A dark arched recess covers the baked closed leaf. The separate hinge leaf
# overlays it and animates open, exposing the shadowed doorway in-game.
def arch_outline(width, height, segments=12):
    radius = width * 0.5
    spring = height - radius
    points = [(-radius, 0.0), (radius, 0.0), (radius, spring)]
    for i in range(1, segments + 1):
        a = math.pi * i / segments
        points.append((radius * math.cos(a), spring + radius * math.sin(a)))
    return points

def make_arch_mesh(name, width, height, depth, material, solid=True):
    contour = arch_outline(width, height)
    if not solid:
        verts = [(x, 0, z) for x, z in contour]
        faces = [tuple(range(len(verts)))]
        mesh = bpy.data.meshes.new(name); mesh.from_pydata(verts, [], faces); mesh.materials.append(material)
        return mesh
    n = len(contour)
    verts = [(x, y, z) for y in (-depth/2, depth/2) for x, z in contour]
    faces = [tuple(range(n)), tuple(range(n, 2*n))[::-1]]
    for i in range(n): faces.append((i, (i+1)%n, (i+1)%n+n, i+n))
    mesh = bpy.data.meshes.new(name); mesh.from_pydata(verts, [], faces); mesh.materials.append(material); mesh.update()
    return mesh

dark = bpy.data.materials.new('House doorway shadow'); dark.diffuse_color = (0.025, 0.018, 0.016, 1); dark.roughness = 1
dark.use_nodes = True; dark.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (0.018, 0.012, 0.01, 1)
wood = bpy.data.materials.new('House door warm oak'); wood.diffuse_color = (0.25, 0.095, 0.035, 1); wood.roughness = 0.72
wood.use_nodes = True; wood.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (0.25, 0.095, 0.035, 1)
wood.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = 0.72
metal = bpy.data.materials.new('House door aged brass'); metal.diffuse_color = (0.7, 0.38, 0.09, 1); metal.metallic = 0.65; metal.roughness = 0.35
metal.use_nodes = True; metal.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (0.7, 0.38, 0.09, 1)
metal.node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value = 0.65
wood2 = bpy.data.materials.new('House door oak panels'); wood2.diffuse_color = (0.34, 0.13, 0.052, 1); wood2.roughness = 0.72
wood2.use_nodes = True; wood2.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (0.34, 0.13, 0.052, 1)
wood2.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = 0.72

door_h = 2.2
door_w = 1.5
bottom = 0.88
# The ground island extended beyond the actual front wall; keep the door flush
# with the facade rather than at the front edge of the removed model base.
front_y = -3.35
door_center_x = 2.55
recess = bpy.data.objects.new('house_doorway', make_arch_mesh('Arched dark doorway', door_w * 1.08, door_h * 1.09, 0, dark, False))
collection.objects.link(recess); recess.parent = None
recess.location = (door_center_x - door_w * 0.54, front_y + 0.018, bottom - door_h * 0.025)

# Door leaves use a local hinge origin at the left jamb, allowing the game to
# rotate the GLTF node by 100 degrees without moving the house shell.
door = bpy.data.objects.new('house_door', make_arch_mesh('Hinged arched oak leaf', door_w, door_h, 0.045, wood, True))
collection.objects.link(door); door.location = (door_center_x - door_w * 0.5, front_y - 0.015, bottom)
door.parent = None
# Add raised panel boards and an aged brass latch directly in hinge-local space.
door.data.materials.append(wood2); door.data.materials.append(metal)
dbm = bmesh.new(); dbm.from_mesh(door.data)
def add_door_box(x, y, z, sx, sy, sz, material_index):
    coords = [(x+dx*sx/2, y+dy*sy/2, z+dz*sz/2) for dx,dy,dz in
              [(-1,-1,-1),(-1,-1,1),(-1,1,-1),(-1,1,1),(1,-1,-1),(1,-1,1),(1,1,-1),(1,1,1)]]
    verts = [dbm.verts.new(v) for v in coords]
    for inds in [(0,2,6,4),(1,5,7,3),(0,4,5,1),(2,3,7,6),(0,1,3,2),(4,6,7,5)]:
        face = dbm.faces.new([verts[i] for i in inds]); face.material_index = material_index
for i in range(3):
    add_door_box(door_w*(i+0.5)/3, -0.030, door_h*0.49, door_w/3-0.055, 0.022, door_h*0.80, 1)
for z in (0.32, 1.10, 1.89): add_door_box(door_w*0.5, -0.048, z, door_w*0.90, 0.055, 0.08, 0)
for x in (0.07, door_w-0.07): add_door_box(x, -0.048, door_h*0.49, 0.06, 0.05, door_h*0.89, 0)
add_door_box(door_w*0.78, -0.085, 1.06, 0.11, 0.10, 0.14, 2)
dbm.to_mesh(door.data); dbm.free(); door.data.update()

# Separate collection, clean local origin and a named root for runtime placement.
root = bpy.data.objects.new('MeshyHouseRoot', None); collection.objects.link(root)
for obj in [body, recess, door]:
    if obj.name not in collection.objects: collection.objects.link(obj)
    obj.parent = root
    obj.matrix_parent_inverse = root.matrix_world.inverted()
    obj.select_set(True)
root.select_set(True)
root.name = 'MeshyHouseRoot'

# Export the local-origin asset before placing its editable scene copy in-world.
bpy.ops.object.select_all(action='DESELECT')
root.select_set(True)
for obj in list(root.children): obj.select_set(True)
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=OUTPUT, export_format='GLB', use_selection=True, export_apply=True,
                          export_animations=False, export_yup=True, export_materials='EXPORT',
                          export_texcoords=True, export_normals=True, export_image_format='AUTO')

# Keep the editable Blender scene with the house at its game location.
layout = json.load(open(os.path.join(ROOT, 'src/shared/layout.json')))
house = layout.get('house', HOUSE)
x, y = house['p']
root.location = (x, y, 0.0); root.rotation_euler.z = house.get('r', HOUSE['yaw'])
root.name = 'Meshy House — playable cottage'
for obj in collection.objects: obj.hide_render = False; obj.hide_viewport = False
bpy.ops.object.select_all(action='DESELECT'); root.select_set(True); bpy.context.view_layer.objects.active = root
bpy.ops.wm.save_as_mainfile(filepath=BLEND)
tris_after = sum(max(0, len(p.vertices) - 2) for p in body.data.polygons)
print('HOUSE EXPORTED', 'tris', tris_before, '->', tris_after, 'scale', round(scale, 4), 'door height', round(door_h, 3), 'house width', round(span.x*scale, 3), 'bounds', tuple(round(v,3) for v in span), 'ground', round(floor_z,3))
