"""Hidden Hoard daily loot, modelled in Blender: brilliant-cut gems and minted coins.

Meshes (the game looks them up by name), all centred at the origin, ~0.6 m across:
  loot_diamond   57-facet style brilliant cut: table, star + kite crown facets, girdle, pavilion to a culet
  loot_ruby      same cut, slightly squatter (jewel, red)
  loot_emerald   step-cut emerald (rectangular, cut corners, stepped crown and pavilion)
  loot_gold      coin: raised rim, edge reeding, a five-point star relief on both faces
  loot_silver    same coin, silver
Materials: loot_gem_diamond / loot_gem_ruby / loot_gem_emerald / loot_gold / loot_silver (the game tunes
them: gems get strong emissive sparkle and clearcoat; coins metalness).

Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/build_loot.py
Out:  public/models/loot.glb
"""
import bpy, bmesh, math, os
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = os.path.join(ROOT, 'public/models/loot.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def mat(name, rgb, metal, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    return m

def finish(bm, name, material):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = False  # crisp facets catch the light
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); me.materials.append(material)
    return o

def brilliant(name, material, R=0.3, table=0.55, crown_h=0.12, pav_h=0.34, n=16):
    """Round brilliant: n-sided girdle band; crown = upper-girdle + star facets up to an octagonal table;
    pavilion = main facets down to a pointed culet. Watertight, flat-shaded facets."""
    ang = lambda i: 2 * math.pi * i / n
    bm = bmesh.new()
    g_top = [bm.verts.new((R * math.cos(ang(i)), R * math.sin(ang(i)), 0.02)) for i in range(n)]
    g_bot = [bm.verts.new((R * math.cos(ang(i)), R * math.sin(ang(i)), -0.02)) for i in range(n)]
    mid = [bm.verts.new((R * 0.8 * math.cos(ang(i + 0.5)), R * 0.8 * math.sin(ang(i + 0.5)), 0.02 + crown_h * 0.5)) for i in range(n)]
    tab = [bm.verts.new((R * table * math.cos(ang(2 * k)), R * table * math.sin(ang(2 * k)), 0.02 + crown_h)) for k in range(n // 2)]
    pm = [bm.verts.new((R * 0.42 * math.cos(ang(i + 0.5)), R * 0.42 * math.sin(ang(i + 0.5)), -0.02 - pav_h * 0.62)) for i in range(n)]
    culet = bm.verts.new((0, 0, -0.02 - pav_h))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((g_bot[i], g_bot[j], g_top[j], g_top[i]))   # girdle band
        bm.faces.new((g_top[i], g_top[j], mid[i]))               # upper girdle facet
        bm.faces.new((mid[i - 1], g_top[i], mid[i]))             # upper girdle facet (between)
    h = n // 2
    for k in range(h):
        t0, t1 = tab[k], tab[(k + 1) % h]
        a, b, c = mid[(2 * k - 1) % n], mid[2 * k], mid[(2 * k + 1) % n]
        bm.faces.new((a, b, t0))       # star facet under each table corner
        bm.faces.new((t0, b, t1))      # bezel facet
        bm.faces.new((b, c, t1))
    bm.faces.new(tab)                  # table
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((g_bot[j], g_bot[i], pm[i]))   # lower girdle facets
        bm.faces.new((pm[i], pm[j], g_bot[j]))
        bm.faces.new((pm[j], pm[i], culet))         # pavilion mains to the culet
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(bm, name, material)

def emerald_cut(name, material, L=0.42, W=0.3, cut=0.07, steps=3, crown_h=0.12, pav_h=0.26):
    """Step cut: an octagonal (cut-corner rectangle) outline, stepped rings up to a big table and down to a keel."""
    def ring(sx, sy, z, c):
        pts = [(sx, sy - c), (sx - c, sy), (-sx + c, sy), (-sx, sy - c), (-sx, -sy + c), (-sx + c, -sy), (sx - c, -sy), (sx, -sy + c)]
        return [bm.verts.new((x, y, z)) for x, y in pts]
    bm = bmesh.new()
    rings = [ring(L, W, -0.015, cut), ring(L, W, 0.015, cut)]
    for s in range(1, steps + 1):  # crown steps inwards and up
        f = 1 - 0.13 * s
        rings.append(ring(L * f, W * f, 0.015 + crown_h * s / steps, cut * f))
    pav = []
    for s in range(1, steps + 1):  # pavilion steps inwards and down
        f = 1 - 0.28 * s
        pav.append(ring(L * f, W * max(0.08, f * 0.85), -0.015 - pav_h * s / steps, cut * f))
    def bridge(a, b, flip=False):
        for i in range(8):
            j = (i + 1) % 8
            bm.faces.new((a[i], a[j], b[j], b[i]) if not flip else (b[i], b[j], a[j], a[i]))
    for k in range(len(rings) - 1): bridge(rings[k], rings[k + 1])
    bm.faces.new(rings[-1])
    prev = rings[0]
    for r in pav: bridge(r, prev); prev = r
    bm.faces.new(list(reversed(prev)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(bm, name, material)

def coin(name, material, R=0.3, T=0.06):
    """Minted coin: cylinder with a raised rim, reeded edge and a five-point star relief on both faces."""
    bm = bmesh.new()
    n = 48
    res = bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=R, radius2=R, depth=T)
    # reeding: push every other edge vertex out a hair
    for v in bm.verts:
        a = math.atan2(v.co.y, v.co.x)
        if abs(math.hypot(v.co.x, v.co.y) - R) < 1e-4 and int(round(a / (2 * math.pi / n))) % 2 == 0:
            v.co.x *= 1.03; v.co.y *= 1.03
    for side in (1, -1):
        z = side * T / 2
        # raised rim ring
        ring = bmesh.ops.create_circle(bm, cap_ends=False, segments=n, radius=R * 0.86)['verts']
        for v in ring: v.co.z = z
        inner = bmesh.ops.create_circle(bm, cap_ends=False, segments=n, radius=R * 0.8)['verts']
        for v in inner: v.co.z = z
        rim = bmesh.ops.create_cone(bm, cap_ends=False, segments=n, radius1=R * 0.97, radius2=R * 0.97, depth=0.012)
        for v in rim['verts']: v.co.z += z + side * 0.006
        # five-point star relief
        pts = []
        for i in range(10):
            a = math.pi / 2 + i * math.pi / 5
            r = R * (0.5 if i % 2 == 0 else 0.21)
            pts.append((r * math.cos(a), r * math.sin(a)))
        top = [bm.verts.new((x, y, z + side * 0.018)) for x, y in pts]
        base = [bm.verts.new((x, y, z + side * 0.001)) for x, y in pts]
        bm.faces.new(top if side > 0 else list(reversed(top)))
        for i in range(10):
            j = (i + 1) % 10
            bm.faces.new((base[i], base[j], top[j], top[i]) if side > 0 else (top[i], top[j], base[j], base[i]))
        centre = bm.verts.new((0, 0, z + side * 0.026))
        for i in range(10):
            j = (i + 1) % 10
            bm.faces.new((top[i], top[j], centre) if side > 0 else (top[j], top[i], centre))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = finish(bm, name, material)
    o.rotation_euler.x = math.pi / 2  # stand the coin on its edge (faces the camera when it spins)
    return o

DIAMOND = mat('loot_gem_diamond', (0.78, 0.95, 1.0), 0.0, 0.03)
RUBY = mat('loot_gem_ruby', (0.92, 0.07, 0.22), 0.0, 0.05)
EMERALD = mat('loot_gem_emerald', (0.08, 0.78, 0.38), 0.0, 0.05)
GOLD = mat('loot_gold', (1.0, 0.74, 0.18), 1.0, 0.22)
SILVER = mat('loot_silver', (0.86, 0.9, 0.95), 1.0, 0.16)

brilliant('loot_diamond', DIAMOND, R=0.3, table=0.55, crown_h=0.13, pav_h=0.36)
brilliant('loot_ruby', RUBY, R=0.27, table=0.6, crown_h=0.11, pav_h=0.28)
emerald_cut('loot_emerald', EMERALD)
coin('loot_gold', GOLD)
coin('loot_silver', SILVER)

bpy.ops.object.select_all(action='SELECT')
for o in scene.objects: bpy.context.view_layer.objects.active = o; break
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_materials='EXPORT')
tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == 'MESH'}
print('LOOT EXPORTED', OUT, tris)
