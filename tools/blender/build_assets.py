# Hidden Hoard asset builder. Models every 3D asset of the forest diorama in
# Blender and exports GLBs the game loads:
#
#   /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/build_assets.py
#
# Writes:
#   public/models/terrain.glb    terrain slab (meadow, forest floor, path, river bed) + water
#   public/models/props.glb      one prototype per prop (trees, bushes, rocks, ferns, flowers, grass)
#                                the game instances them from src/shared/layout.json
#   public/models/adventurer.glb rigged hero with Idle / Walk / Run / Search / Cheer / Sad
#   public/models/treasures.glb  gem, ring, egg, crown, amulet (material 'treasure' is recoloured daily)
#   art/hidden_hoard.blend       source file with the whole diorama laid out for preview
#
# Coordinates: game (x, y-up, z) == Blender (x, -z, y) because glTF export maps
# Blender (X, Y, Z) to (X, Z, -Y).
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, Matrix, noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
L = json.load(open(os.path.join(ROOT, 'src', 'shared', 'layout.json')))
random.seed(42)
bpy.ops.wm.read_factory_settings(use_empty=True)
PREVIEW = '--preview' in sys.argv


def srgb(h):
    c = [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def lerp(a, b, t):
    return [a[i] + (b[i] - a[i]) * t for i in range(3)]


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


_mats = {}


def mat(name, hexc=0xFFFFFF, rough=0.8, metal=0.0, emit=None, vc=False):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*srgb(hexc), 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if emit is not None:
        p.inputs['Emission Color'].default_value = (*srgb(emit), 1)
        p.inputs['Emission Strength'].default_value = 3.0
    if vc:
        a = nt.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'Col'
        nt.links.new(a.outputs['Color'], p.inputs['Base Color'])
    _mats[name] = m
    return m


VC = mat('vc', vc=True, rough=0.85)


def collection(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


def bm_to_obj(bm, name, coll, material=VC):
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def g2b(x, y, z):
    """game -> blender coords"""
    return Vector((x, -z, y))


# ------------------------------------------------------------------ fields
def seg_dist(px, pz, ax, az, bx, bz):
    dx, dz = bx - ax, bz - az
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)))
    cx, cz = ax + dx * t, az + dz * t
    return math.hypot(px - cx, pz - cz), t


def poly_field(pts, x, z):
    """distance to a polyline of [x, z, width] and the half-width there"""
    best = (1e9, 1.0)
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        d, t = seg_dist(x, z, a[0], a[1], b[0], b[1])
        if d < best[0]:
            best = (d, (a[2] + (b[2] - a[2]) * t) / 2)
    return best


def meadow_f(x, z):
    m = 0.0
    for cx, cz, r in L['meadow']:
        d = math.hypot(x - cx, z - cz)
        m = max(m, 1 - smooth(r * 0.75, r * 1.15, d))
    return m


PLAY = L['gladeBounds']


def outside(x, z):
    """metres outside the walkable glade (negative inside)"""
    return max(PLAY['x0'] - x, x - PLAY['x1'], PLAY['z0'] - z, z - PLAY['z1'])


def height(x, z):
    d, w = poly_field(L['river'], x, z)
    out = outside(x, z)
    h = 0.06 * noise.noise(Vector((x * 0.3, z * 0.3, 0.3)))
    h += 0.1 * (1 - meadow_f(x, z))
    hills = smooth(-2, 24, out) * (3.6 + 2.6 * noise.noise(Vector((x * 0.06, z * 0.06, 1.7))))
    hills += 0.7 * noise.noise(Vector((x * 0.16, z * 0.16, 4.0))) * smooth(0, 10, out)
    hills *= smooth(w + 1.0, w + 10.0, d)  # the valley opens around the river
    dp, wp = poly_field(L['path'], x, z)
    hills *= 0.55 + 0.45 * smooth(wp, wp + 3, dp)  # the path cuts gently through
    h += hills
    bed = 1 - smooth(w * 0.5, w + 0.8, d)
    return h * (1 - bed) - 0.75 * bed


C_MEADOW = srgb(0xB4D334)
C_MEADOW2 = srgb(0x9CC22A)
C_FOREST = srgb(0x5F8F24)
C_PATH = srgb(0xA86A34)
C_BANK = srgb(0x8A5A2E)
C_BED = srgb(0x2E7FA0)


def ground_color(x, z):
    n = noise.noise(Vector((x * 1.3, z * 1.3, 2.0)))
    m = meadow_f(x, z)
    out = outside(x, z)
    floor = lerp(C_FOREST, srgb(0x3F6E1C), smooth(0, 22, out) * (0.6 + 0.4 * n))
    c = lerp(floor, lerp(C_MEADOW2, C_MEADOW, 0.5 + 0.5 * n), m)
    # soft canopy shadows on the meadow edges
    c = [v * (0.92 + 0.08 * n) for v in c]
    dp, wp = poly_field(L['path'], x, z)
    c = lerp(c, lerp(C_PATH, C_BANK, 0.3 + 0.3 * n), 1 - smooth(wp * 0.7, wp + 0.12, dp))
    dr, wr = poly_field(L['river'], x, z)
    c = lerp(c, C_BANK, 1 - smooth(wr + 0.15, wr + 0.45, dr))
    c = lerp(c, C_BED, 1 - smooth(wr * 0.6, wr + 0.05, dr))
    return c


def outline_cut(bm):
    pts = L['outline']
    cx = sum(p[0] for p in pts) / len(pts)
    cz = sum(p[1] for p in pts) / len(pts)
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        nx, nz = b[1] - a[1], -(b[0] - a[0])
        if (cx - a[0]) * nx + (cz - a[1]) * nz > 0:
            nx, nz = -nx, -nz
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=g2b(a[0], 0, a[1]), plane_no=g2b(nx, 0, nz).normalized(), clear_outer=True)


def color_layer(bm):
    return bm.loops.layers.float_color.new('Col')


def paint_face(f, col, rgb):
    for lp in f.loops:
        lp[col] = (*rgb, 1)


# ------------------------------------------------------------------ terrain
def build_terrain(coll):
    """One continuous ground mesh to the world edge: no slab, no sides."""
    Wd = L['world']
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=288, y_segments=252, size=1.0)
    sx, sz = (Wd['x1'] - Wd['x0']) / 2 + 2, (Wd['z1'] - Wd['z0']) / 2 + 2
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sz
        v.co.z = height(v.co.x, -v.co.y)
    col = color_layer(bm)
    vcol = {v: ground_color(v.co.x, -v.co.y) for v in bm.verts}
    for f in bm.faces:
        for lp in f.loops:
            lp[col] = (*vcol[lp.vert], 1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm_to_obj(bm, 'terrain', coll)


def build_water(coll):
    """The river surface along its whole course."""
    Wd = L['world']
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=200, y_segments=40, size=1.0)
    for v in bm.verts:
        v.co.x *= (Wd['x1'] - Wd['x0']) / 2 + 4
        v.co.y = v.co.y * 10 - 9.5  # game z band -0.5 .. 19.5
    dead = []
    for f in bm.faces:
        c = f.calc_center_median()
        d, w = poly_field(L['river'], c.x, -c.y)
        if d > w + 0.7:
            dead.append(f)
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    for v in bm.verts:
        v.co.z = -0.25
    col = color_layer(bm)
    for f in bm.faces:
        paint_face(f, col, srgb(0x2FA8DC))
    return bm_to_obj(bm, 'water', coll, mat('water', 0x2FA8DC, rough=0.05))


def write_heightfield():
    """Float32 grid of ground heights for the game (x0,z0,step in shared/config.ts)."""
    import struct
    Wd = L['world']
    step = 0.5
    nx = int((Wd['x1'] - Wd['x0']) / step) + 1
    nz = int((Wd['z1'] - Wd['z0']) / step) + 1
    vals = [height(Wd['x0'] + i * step, Wd['z0'] + j * step) for j in range(nz) for i in range(nx)]
    with open(os.path.join(ROOT, 'public', 'models', 'heights.bin'), 'wb') as fh:
        fh.write(struct.pack('<%df' % len(vals), *vals))
    print('heightfield', nx, nz)


# ------------------------------------------------------------------ props
def jitter(bm, amt, seed):
    for v in bm.verts:
        n = noise.noise_vector(v.co * 3.1 + Vector((seed, seed * 2, 0)))
        v.co += n * amt


def shade_faces(bm, col, base, lo=0.55, hi=1.08, zmin=0, zmax=1, var=0.06, seed=0):
    rnd = random.Random(seed)
    for f in bm.faces:
        c = f.calc_center_median()
        up = max(0.0, f.normal.z)
        ht = smooth(zmin, zmax, c.z)
        k = lo + (hi - lo) * (0.45 * up + 0.55 * ht) + rnd.uniform(-var, var)
        paint_face(f, col, [min(1.0, v * k) for v in base])


def add_blob(bm, col, center, radius, base, subdiv=2, squash=0.78, seed=0, zr=(0, 1)):
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=subdiv, radius=radius)
    for v in tmp.verts:
        v.co.z *= squash
    jitter(tmp, radius * 0.16, seed)
    for v in tmp.verts:
        v.co += center
    c2 = tmp.loops.layers.float_color.new('Col')
    shade_faces(tmp, c2, base, zmin=zr[0], zmax=zr[1], seed=seed)
    merge(bm, tmp, col)


def merge(dst, src, col):
    """append src bmesh into dst, keeping the colour layer"""
    scol = src.loops.layers.float_color.get('Col')
    vmap = {}
    for v in src.verts:
        vmap[v] = dst.verts.new(v.co)
    for f in src.faces:
        try:
            nf = dst.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            continue
        for la, lb in zip(f.loops, nf.loops):
            lb[col] = la[scol] if scol else (1, 1, 1, 1)
    src.free()


def add_limb(bm, col, a, b, r0, r1, rgb, segs=7, seed=0):
    tmp = bmesh.new()
    d = b - a
    bmesh.ops.create_cone(tmp, cap_ends=True, segments=segs, radius1=r0, radius2=r1, depth=d.length)
    rot = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(tmp, matrix=Matrix.Translation((a + b) / 2) @ rot, verts=tmp.verts)
    c2 = tmp.loops.layers.float_color.new('Col')
    shade_faces(tmp, c2, rgb, lo=0.6, hi=1.0, zmin=0, zmax=2.5, seed=seed)
    merge(bm, tmp, col)


LEAF = [srgb(0x5DA52C), srgb(0x6FB534), srgb(0x4E9426)]
BARK = srgb(0x7A4A2A)


def make_tree(v, coll, far=False):
    rnd = random.Random(100 + v)
    sub = 1 if far else 2
    bm = bmesh.new()
    col = color_layer(bm)
    H = [1.35, 1.6, 1.2][v]
    add_limb(bm, col, Vector((0, 0, -0.05)), Vector((0, 0, H)), 0.2, 0.11, BARK, seed=v)
    # roots
    for i in range(0 if far else 4):
        ang = i * math.pi / 2 + 0.4
        add_limb(bm, col, Vector((0, 0, 0.18)), Vector((math.cos(ang) * 0.38, math.sin(ang) * 0.38, -0.04)), 0.08, 0.03, BARK, segs=5)
    tops = []
    for i in range(4):
        ang = i * math.pi / 2 + rnd.uniform(-0.4, 0.4)
        a = Vector((0, 0, H * rnd.uniform(0.55, 0.8)))
        b = a + Vector((math.cos(ang) * 0.75, math.sin(ang) * 0.75, rnd.uniform(0.45, 0.75)))
        add_limb(bm, col, a, b, 0.08, 0.04, BARK, segs=5)
        tops.append(b)
    tops.append(Vector((0, 0, H + 0.2)))
    green = LEAF[v]
    zr = (H - 0.2, H + 1.4)
    for i, t in enumerate(tops):
        add_blob(bm, col, t + Vector((0, 0, 0.35)), rnd.uniform(0.62, 0.78), green, subdiv=sub, seed=v * 10 + i, zr=zr)
    for i in range(3 if far else 5):
        ang = rnd.uniform(0, 6.28)
        r = rnd.uniform(0.4, 0.8)
        add_blob(bm, col, Vector((math.cos(ang) * r, math.sin(ang) * r, H + rnd.uniform(0.7, 1.15))), rnd.uniform(0.45, 0.62),
                 [c * 1.08 for c in green], subdiv=sub, seed=v * 10 + 7 + i, zr=zr)
    # Scalloped leaf clusters break the large canopy masses into layered foliage.
    if not far:
        for i in range(22):
            a = i * 2.39996
            radius = 0.45 + 0.65 * rnd.random()
            z = H + 0.4 + rnd.random() * 0.95
            add_blob(bm, col, Vector((math.cos(a) * radius, math.sin(a) * radius, z)),
                     rnd.uniform(0.22, 0.36), [min(1, c * 1.12) for c in green],
                     subdiv=1, seed=300 + v * 30 + i, zr=zr)
    return bm_to_obj(bm, f'tree_far_{v}' if far else f'tree_{v}', coll)


def make_bush(v, coll):
    rnd = random.Random(200 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    g = [srgb(0x4F9A2A), srgb(0x3F8A28)][v]
    for i in range(5 + v):
        ang = rnd.uniform(0, 6.28)
        r = rnd.uniform(0.0, 0.35)
        add_blob(bm, col, Vector((math.cos(ang) * r, math.sin(ang) * r, rnd.uniform(0.22, 0.42))), rnd.uniform(0.28, 0.4), g,
                 subdiv=2, seed=50 + v * 9 + i, zr=(0, 0.8))
    return bm_to_obj(bm, f'bush_{v}', coll)


def make_rock(v, coll):
    bm = bmesh.new()
    col = color_layer(bm)
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=1, radius=0.5)
    sx, sy, sz = [(1.2, 1.0, 0.8), (1.0, 0.9, 0.95), (1.3, 0.8, 0.6)][v]
    for vert in tmp.verts:
        vert.co.x *= sx
        vert.co.y *= sy
        vert.co.z *= sz
    jitter(tmp, 0.09, 30 + v)
    for vert in tmp.verts:
        vert.co.z = max(vert.co.z, -0.12) + 0.12 * sz
    c2 = tmp.loops.layers.float_color.new('Col')
    shade_faces(tmp, c2, srgb(0xA49EA6), lo=0.55, hi=1.12, zmin=0, zmax=0.8, var=0.04, seed=v)
    merge(bm, tmp, col)
    # a lick of moss on top
    return bm_to_obj(bm, f'rock_{v}', coll)


def make_fern(coll):
    rnd = random.Random(300)
    bm = bmesh.new()
    col = color_layer(bm)
    n = 13
    for i in range(n):
        ang = i / n * 6.283 + rnd.uniform(-0.15, 0.15)
        length = rnd.uniform(0.75, 1.05)
        rise = rnd.uniform(0.45, 0.75)
        segs = 6
        ring = []
        for s in range(segs + 1):
            t = s / segs
            r = t * length
            z = rise * math.sin(t * math.pi * 0.85) + 0.02
            w = 0.09 * math.sin(math.pi * min(1, t * 1.1 + 0.05))
            d = Vector((math.cos(ang), math.sin(ang), 0))
            sd = Vector((-d.y, d.x, 0))
            c = d * r + Vector((0, 0, z))
            ring.append((bm.verts.new(c + sd * w + Vector((0, 0, -0.03))), bm.verts.new(c + Vector((0, 0, 0.02))),
                         bm.verts.new(c - sd * w + Vector((0, 0, -0.03)))))
        for s in range(segs):
            a, b = ring[s], ring[s + 1]
            k = 0.6 + 0.5 * (s / segs)
            for f in (bm.faces.new((a[0], b[0], b[1], a[1])), bm.faces.new((a[1], b[1], b[2], a[2]))):
                paint_face(f, col, [min(1, c * k) for c in lerp(srgb(0x3E8A22), srgb(0x8CC63F), s / segs)])
    return bm_to_obj(bm, 'fern', coll)


def make_flower(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    add_limb(bm, col, Vector((0, 0, 0)), Vector((0, 0, 0.16)), 0.012, 0.01, srgb(0x4E8A22), segs=4)
    for i in range(5):
        a = i / 5 * 6.283
        add_blob(bm, col, Vector((math.cos(a) * 0.045, math.sin(a) * 0.045, 0.17)), 0.035, srgb(0xFFFFFF), subdiv=1, squash=0.4, seed=i)
    add_blob(bm, col, Vector((0, 0, 0.18)), 0.025, srgb(0xFFC94D), subdiv=1, squash=0.6)
    return bm_to_obj(bm, 'flower', coll)


def make_grass(coll):
    rnd = random.Random(400)
    bm = bmesh.new()
    col = color_layer(bm)
    for i in range(6):
        a = rnd.uniform(0, 6.28)
        base = Vector((math.cos(a) * 0.05, math.sin(a) * 0.05, 0))
        tip = base * 3 + Vector((0, 0, rnd.uniform(0.16, 0.26)))
        side = Vector((-math.sin(a), math.cos(a), 0)) * 0.022
        f = bm.faces.new((bm.verts.new(base - side), bm.verts.new(base + side), bm.verts.new(tip)))
        paint_face(f, col, srgb(0x7DB534))
    return bm_to_obj(bm, 'grass', coll)


# ------------------------------------------------------------------ treasures
def build_treasures(coll):
    T = mat('treasure', 0xE0313C, rough=0.15, metal=0.1)
    G = mat('gold', 0xE8B53A, rough=0.25, metal=1.0)
    out = []

    def obj(name, mats):
        ob = bpy.context.active_object
        ob.name = name
        for m in mats:
            ob.data.materials.append(m)
        for c in ob.users_collection:
            c.objects.unlink(ob)
        coll.objects.link(ob)
        out.append(ob)
        return ob

    def join(objs, name):
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        o = bpy.context.active_object
        o.name = name
        return o

    # gem (brilliant cut)
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.16, radius2=0.1, depth=0.07, location=(0, 0, 0.035))
    a = obj('gem_top', [T])
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.16, radius2=0.0, depth=0.2, location=(0, 0, -0.1), rotation=(math.pi, 0, 0))
    b = obj('gem_bot', [T])
    join([a, b], 'treasure_gem')
    # ring
    bpy.ops.mesh.primitive_torus_add(major_radius=0.12, minor_radius=0.025, major_segments=24, minor_segments=8, rotation=(math.pi / 2, 0, 0))
    a = obj('ring_band', [G])
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.055, location=(0, 0, 0.15))
    b = obj('ring_stone', [T])
    join([a, b], 'treasure_ring')
    # egg
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.13)
    e = obj('treasure_egg', [T])
    e.scale = (1, 1, 1.3)
    bpy.ops.object.shade_smooth()
    # crown
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.15, depth=0.1, end_fill_type='NOTHING')
    parts = [obj('crown_band', [G])]
    for i in range(6):
        ang = i / 6 * 6.283
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.04, depth=0.1, location=(math.cos(ang) * 0.15, math.sin(ang) * 0.15, 0.1))
        parts.append(obj('crown_spike', [G]))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.025, location=(math.cos(ang) * 0.155, math.sin(ang) * 0.155, 0.0))
        parts.append(obj('crown_jewel', [T]))
    join(parts, 'treasure_crown')
    # amulet
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.13, depth=0.04, rotation=(math.pi / 2, 0, 0))
    a = obj('amulet_disc', [G])
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.07, location=(0, -0.03, 0))
    b = obj('amulet_stone', [T])
    bpy.ops.mesh.primitive_torus_add(major_radius=0.03, minor_radius=0.01, location=(0, 0, 0.16), rotation=(math.pi / 2, 0, 0))
    c = obj('amulet_loop', [G])
    join([a, b, c], 'treasure_amulet')
    return [o for o in coll.objects]


# ------------------------------------------------------------------ export
def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def export(objs, name):
    select_only(objs)
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', name), export_format='GLB', use_selection=True,
                              export_apply=True, export_animations=False)
    print('exported', name)


c_terrain = collection('Terrain')
c_props = collection('Props')
c_treasure = collection('Treasures')
c_preview = collection('World_Preview')

terrain = build_terrain(c_terrain)
water = build_water(c_terrain)
write_heightfield()
KAYKIT = os.path.join(ROOT, 'art', 'kaykit')  # KayKit Forest Nature Pack (CC0, Kay Lousberg)


def kaykit(src, name, height=None, width=None, decimate=1.0):
    """Import a KayKit model as one mesh standing on the origin, sized to our layout's conventions."""
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KAYKIT, f'{src}_Color1.gltf'))
    new = [o for o in bpy.context.scene.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.active_object
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    for o in new:
        if o is not ob and o.name in bpy.data.objects:
            bpy.data.objects.remove(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    vs = [v.co for v in ob.data.vertices]
    mn = Vector([min(c[i] for c in vs) for i in range(3)])
    mx = Vector([max(c[i] for c in vs) for i in range(3)])
    k = height / (mx.z - mn.z) if height else width / max(mx.x - mn.x, mx.y - mn.y)
    for v in ob.data.vertices:
        v.co = Vector(((v.co.x - (mn.x + mx.x) / 2) * k, (v.co.y - (mn.y + mx.y) / 2) * k, (v.co.z - mn.z) * k))
    if decimate < 1:
        md = ob.modifiers.new('dec', 'DECIMATE')
        md.ratio = decimate
        bpy.ops.object.modifier_apply(modifier='dec')
    for c in ob.users_collection:
        c.objects.unlink(ob)
    c_props.objects.link(ob)
    ob.name = ob.data.name = name
    return ob


# trees ~3 m tall at layout scale 1 (the layout scales them to 4.5-7 m), like the old procedural set
TREES = [('Tree_1_A', 3.0), ('Tree_1_C', 3.6), ('Tree_1_B', 3.2)]
props = [kaykit(src, f'tree_{v}', height=h) for v, (src, h) in enumerate(TREES)] + \
    [kaykit(src, f'tree_far_{v}', height=h, decimate=0.5) for v, (src, h) in enumerate(TREES)] + \
    [kaykit('Bush_1_E', 'bush_0', width=1.15), kaykit('Bush_1_G', 'bush_1', width=1.1)] + \
    [kaykit('Rock_3_A', 'rock_0', width=1.15), kaykit('Rock_3_E', 'rock_1', width=1.05), kaykit('Rock_3_C', 'rock_2', width=1.2)] + \
    [make_fern(c_props), make_flower(c_props), make_grass(c_props)]
treasures = build_treasures(c_treasure)

export([terrain, water], 'terrain.glb')
export(props, 'props.glb')
export(treasures, 'treasures.glb')

# lay the world out with linked duplicates so the .blend is a real, browsable scene
byname = {o.name: o for o in props}
def place(src, it):
    d = src.copy()
    c_preview.objects.link(d)
    x, z = it['p']
    d.location = g2b(x, height(x, z), z)
    d.rotation_euler = (0, 0, it.get('r', 0))
    d.scale = (it.get('s', 1),) * 3
for it in L['trees']:
    place(byname[f"tree_{it['v']}"], it)
for it in L['forest']:
    place(byname[f"tree_far_{it['v']}" if it['far'] else f"tree_{it['v']}"], it)
for it in L['bushes']:
    place(byname[f"bush_{it['v']}"], it)
for it in L['rocks']:
    place(byname[f"rock_{it['v']}"], it)
for it in L['ferns']:
    place(byname['fern'], it)
for i, o in enumerate(props):
    o.location.x += 60 + i * 3
    o.hide_render = True

sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
sun.data.energy = 3.5
sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(-35))
bpy.context.scene.collection.objects.link(sun)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art', 'hidden_hoard.blend'))
print('ASSETS OK')
