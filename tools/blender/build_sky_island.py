"""Hidden Hoard floating island, modelled in Blender: the sculpted rocky underside of the playable
forest, its roots / moss / vines, waterfalls fitted to the cliff, and three distant island variants.

The top edge follows the game's organic coast exactly (tools/island/coast.json, exported from
src/shared/island.ts), so the playable terrain and its boundary are untouched.

Sculpting (all deterministic, mathutils.noise):
  - one connected body: dense rings hanging from the coast, tapering through a slight overhang
    into several hanging rock lobes (not a single cone)
  - large rock masses (fbm), vertical ridges and crevices (stretched ridged noise), horizontal
    strata ledges, voronoi cracks; smoothed, then decimated to a game budget
  - erosion channels below each river mouth so the water cascades down a groove
  - painted vertex colours: grass lip > root-filled soil > layered warm rock, moss on ledges and
    upward faces, darker crevices, cooler deep rock
Meshes (game looks them up by name):
  island_body, island_foliage (roots, vines, leaf and moss clumps), waterfall_0..n,
  isle_a, isle_b, isle_spire (unit islands ~10 m radius, grassy tops)

Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/build_sky_island.py
Out:  public/models/sky_island.glb
"""
import bpy, bmesh, json, math, os, random
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
DATA = json.load(open(os.path.join(ROOT, 'tools/island/coast.json')))
OUT = os.path.join(ROOT, 'public/models/sky_island.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
random.seed(7)
TAU = math.pi * 2

def B(x, y, zg):
    """game (x, up=y, z) -> Blender (x, -z, up)"""
    return Vector((x, -zg, y))

def hexc(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return Vector([((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c])  # sRGB -> linear

GRASS, MOSS, MOSS2, SOIL, ROOTC = hexc('#6E9440'), hexc('#557A31'), hexc('#6B8C3A'), hexc('#5A4430'), hexc('#6B5139')
ROCKS = [hexc('#B8A083'), hexc('#A08C74'), hexc('#C7B08F'), hexc('#93826F'), hexc('#AE9C82')]
DEEP, CRACK = hexc('#7D746B'), hexc('#5A5048')

def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t)

def fbm(p, oct=4):
    return noise.fractal(p, 1.0, 2.0, oct, noise_basis='PERLIN_ORIGINAL')

# ------------------------------------------------------------------ body builder
def build_body(name, top, centre, depth_fn, scale=1.0, channels=(), seed=0.0):
    """top: list of Blender Vectors (closed coast ring at ground height). Returns the object."""
    n = len(top)
    K = 46; T_END = 0.72   # side rings down to here, then a rounded dome closes the bottom
    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    verts, tvals, info = [], [], []
    cx, cy = centre
    meanR = sum(math.hypot(p.x - cx, p.y - cy) for p in top) / n
    def side(p, t):
        a = math.atan2(p.y - cy, p.x - cx)
        D = depth_fn(a, p)
        # profile: tiny lip overhang, then a steepening inverted mountain
        f = (1 - t ** 1.7) ** 0.7 * (1 - 0.25 * t)
        if t < 0.12: f += 0.025 * math.sin(math.pi * t / 0.12)
        ax, ay = cx + t * 7 * scale, cy - t * 5 * scale      # the axis drifts: hangs asymmetrically
        # lower down the cross-section relaxes from the coast shape into a lumpy round body,
        # so the map's corners never taper into pyramid edges
        rr = math.hypot(p.x - cx, p.y - cy)
        lump = 1 + 0.12 * noise.noise(Vector((math.cos(a) * 1.8, math.sin(a) * 1.8, seed + 9)))
        rb = rr + (meanR * 0.92 * lump - rr) * smooth(0.04, 0.5, t)
        return Vector((ax + math.cos(a) * rb * f, ay + math.sin(a) * rb * f, p.z - t * D)), a, D
    for k in range(K + 1):
        t = T_END * (k / K) ** 1.35
        for p in top:
            v, a, D = side(p, t); verts.append(v); tvals.append(t); info.append((a, D))
    faces = []
    for k in range(K):
        for i in range(n):
            a, b = k * n + i, k * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    # dome: rings whose vertex count halves (or thirds) each step, so triangles stay even: no pole star
    prev = list(range(K * n, K * n + n)); m = n
    last = [verts[i].copy() for i in prev]
    lc = Vector((sum(v.x for v in last) / n, sum(v.y for v in last) / n, sum(v.z for v in last) / n))
    Dbot = sum(info[i][1] for i in prev) / n * (1.06 - T_END)
    steps = []
    while m > 5:
        q = 2 if m % 2 == 0 else 3 if m % 3 == 0 else 0
        if not q: break
        m //= q; steps.append((m, q))
    for si, (m, q) in enumerate(steps):
        rf = 1 - (si + 1) / (len(steps) + 0.6)
        ring = []
        for j in range(m):
            src = last[(j * q) % n] if q else last[0]
            # average the outer ring points this vertex covers, then pull towards the centre
            idxs = [(j * (n // m) + u) % n for u in range(n // m)]
            ox = sum(last[u].x for u in idxs) / len(idxs); oy = sum(last[u].y for u in idxs) / len(idxs); oz = sum(last[u].z for u in idxs) / len(idxs)
            x = lc.x + (ox - lc.x) * rf; y = lc.y + (oy - lc.y) * rf
            z = oz + (lc.z - oz) * (1 - rf) - Dbot * (1 - rf * rf) ** 0.5 * (1 - rf * 0.3)
            ring.append(len(verts)); verts.append(Vector((x, y, z)))
            tvals.append(T_END + (1 - T_END) * (1 - rf)); info.append((math.atan2(y - cy, x - cx), Dbot))
        pm = len(prev)
        for i in range(pm):
            j = i // q
            faces.append((prev[i], prev[(i + 1) % pm], ring[j % m]) if (i + 1) % q else (prev[i], prev[(i + 1) % pm], ring[(j + 1) % m], ring[j % m]))
        prev = ring
    tip = len(verts)
    verts.append(Vector((lc.x, lc.y, lc.z - Dbot))); tvals.append(1.0); info.append((0, Dbot))
    for i in range(len(prev)): faces.append((prev[i], prev[(i + 1) % len(prev)], tip))
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    bm = bmesh.new(); bm.from_mesh(me); bm.normal_update()
    bm.verts.ensure_lookup_table()
    # sculpt along the normal
    for v in bm.verts:
        t = tvals[v.index]
        w = smooth(0.0, 0.045, t)
        if w <= 0: continue
        p = v.co / scale + off
        big = fbm(p * 0.045) * 3.4
        rid = 1 - abs(noise.noise(Vector((p.x * 0.16, p.y * 0.16, p.z * 0.035)), noise_basis='PERLIN_ORIGINAL'))
        ridge = (rid ** 3) * 1.6
        layer = p.z / 3.1 + noise.noise(p * 0.06) * 0.8
        s = layer - math.floor(layer)
        # each rock layer: a sharp undercut at its base, a shelf that slopes back up to the next
        strata = 1.7 * smooth(0.0, 0.1, s) * (1 - s) ** 0.7 * (0.6 + 0.4 * noise.noise(p * 0.11 + Vector((3, 3, 3))))
        cell = noise.voronoi(p * 0.085, distance_metric='DISTANCE')[0]
        crack = -1.1 * (1 - smooth(0.0, 0.12, cell[1] - cell[0]))
        d = (big + ridge + strata + crack) * scale * (0.35 + 0.65 * w) * (1 - 0.6 * t) * (1 - 0.55 * smooth(0.85, 1.0, t))
        # erosion channels under river mouths: a smooth groove for the water
        a = info[v.index][0]
        for ca in channels:
            da = abs(math.atan2(math.sin(a - ca), math.cos(a - ca)))
            g = math.exp(-(da / 0.05) ** 2) * (1 - smooth(0.15, 0.45, t))
            d = d * (1 - g) - 1.3 * g * scale
        v.co += v.normal * d
        # hanging lobes in the lower half
        if t > 0.4:
            lob = noise.noise(Vector((p.x * 0.022, p.y * 0.022, 4.0))) * 0.5 + 0.5
            v.co.z -= (lob ** 2) * 14 * scale * smooth(0.3, 0.75, t)
    bm.to_mesh(me); bm.free()
    # soften, then reduce to a game budget
    sm = o.modifiers.new('smooth', 'SMOOTH'); sm.factor = 0.35; sm.iterations = 1
    vg = o.vertex_groups.new(name='free')
    vg.add([i for i, t in enumerate(tvals) if t > 0.03], 1.0, 'REPLACE')
    sm.vertex_group = 'free'
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.modifier_apply(modifier='smooth')
    return o, tvals

def paint(o, top_z_at, scale=1.0, seed=0.0):
    """vertex colours from depth below the coast, facing, strata and cracks"""
    me = o.data
    attr = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    me.color_attributes.active_color = attr
    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    for v in me.vertices:
        p = v.co; q = p / scale + off
        dz = (top_z_at(p) - p.z) / scale
        nz = v.normal.z
        if dz < 0.35: c = GRASS.copy()
        elif dz < 0.8: c = MOSS.lerp(SOIL, smooth(0.35, 0.8, dz))
        elif dz < 1.8: c = SOIL.lerp(ROOTC, 0.4 * (noise.noise(q * 0.9) * 0.5 + 0.5))
        else:
            layer = int(math.floor(q.z / 2.4 + noise.noise(q * 0.07) * 0.9))
            c = ROCKS[layer % len(ROCKS)].lerp(ROCKS[(layer + 2) % len(ROCKS)], noise.noise(q * 0.2) * 0.5 + 0.5)
            cell = noise.voronoi(q * 0.085, distance_metric='DISTANCE')[0]
            c = c.lerp(CRACK, 0.5 * (1 - smooth(0.0, 0.12, cell[1] - cell[0])))
            c = c.lerp(DEEP, smooth(10, 45, dz) * 0.45)
            mossy = smooth(0.15, 0.6, nz) * (1 - smooth(6, 22, dz)) + 0.35 * max(0, noise.noise(q * 0.12)) * (1 - smooth(4, 14, dz))
            c = c.lerp(MOSS2 if noise.noise(q * 0.5) > 0 else MOSS, min(0.9, mossy))
        c *= 0.93 + 0.12 * (noise.noise(q * 1.7) * 0.5 + 0.5)
        attr.data[v.index].color = (c.x, c.y, c.z, 1)

def finish(o, ratio):
    bpy.context.view_layer.objects.active = o
    for x in scene.objects: x.select_set(x == o)
    if ratio < 1:
        dec = o.modifiers.new('dec', 'DECIMATE'); dec.ratio = ratio
        bpy.ops.object.modifier_apply(modifier='dec')
    for poly in o.data.polygons: poly.use_smooth = True
    try: bpy.ops.object.shade_smooth_by_angle(angle=math.radians(42))
    except Exception: pass

# ------------------------------------------------------------------ main island
coast = [B(x, h - 0.02, z) for x, z, h in DATA['coast']]
exits = DATA['exits']
chan = [-e['angle'] for e in exits]  # game angle atan2(z,x) -> Blender atan2(-z,x)
def main_depth(a, p):
    return 40 + 9 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, 0.5))) + 5 * noise.noise(Vector((math.cos(a) * 5, math.sin(a) * 5, 3)))
body, tv = build_body('island_body', coast, (0.0, 0.0), main_depth, 1.0, chan, 0.0)
coast_z = {}
def top_z_main(p):
    a = math.atan2(p.y, p.x); i = int(round(((a / TAU) % 1) * len(coast))) % len(coast)
    return coast[i].z
paint(body, top_z_main)
finish(body, 0.6)

bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
def surface(a, z, r_from=140.0):
    """outermost cliff point at Blender angle a and height z"""
    o = Vector((math.cos(a) * r_from, math.sin(a) * r_from, z))
    hit = bvh.ray_cast(o, Vector((-math.cos(a), -math.sin(a), 0)))
    return hit[0]

# ------------------------------------------------------------------ waterfalls (fitted to the channels)
WATER_Y = DATA['waterY']
for wi, e in enumerate(exits):
    a = -e['angle']; R = e['r']; w = e['w'] * 0.92
    ca, sa = math.cos(a), math.sin(a)
    tx, ty = -sa, ca  # across the fall
    centre = []
    # start ~1.2 m back inside the river so the sheet overlaps the river's end, then over the lip
    for dr in (-1.2, -0.5, 0.0):
        centre.append(Vector((ca * (R + dr), sa * (R + dr), WATER_Y + (0.0 if dr < 0 else -0.05))))
    z = WATER_Y - 0.4; r_last = R + 0.25; hug_end = WATER_Y - 12
    while z > WATER_Y - 60:
        s = surface(a, z)
        r_s = (s.xy.length + 0.35) if s else r_last
        if z > hug_end:
            r = max(r_s, r_last - 0.15)     # cascade down the groove, never back into the rock
        else:
            r = max(r_last + 0.12, r_s)     # free fall, drifting slightly outwards
        centre.append(Vector((ca * r, sa * r, z)))
        r_last = r
        z -= 0.9 if z > hug_end else 2.5
    verts, faces, uvs, L = [], [], [], 0.0
    for j, c in enumerate(centre):
        if j: L += (c - centre[j - 1]).length
        k = j / (len(centre) - 1)
        ww = w * (1 + 0.5 * k)
        for s_ in (-0.5, 0.5):
            verts.append(tuple(c + Vector((tx, ty, 0)) * ww * s_)); uvs.append((s_ + 0.5, L))
        if j: b = (j - 1) * 2; faces.append((b, b + 1, b + 3, b + 2))
    me = bpy.data.meshes.new(f'waterfall_{wi}'); me.from_pydata(verts, [], faces); me.update()
    uvl = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices: uvl.data[li].uv = (uvs[me.loops[li].vertex_index][0], uvs[me.loops[li].vertex_index][1] / L)
    # second channel (uv1.x) = metres along the fall, for constant-speed streaks
    uv2 = me.uv_layers.new(name='Len')
    for poly in me.polygons:
        for li in poly.loop_indices: uv2.data[li].uv = (uvs[me.loops[li].vertex_index][1], 0)
    o = bpy.data.objects.new(f'waterfall_{wi}', me); scene.collection.objects.link(o)
    for poly in me.polygons: poly.use_smooth = True

# ------------------------------------------------------------------ roots, vines, leaf and moss clumps
fol_v, fol_f, fol_c = [], [], []
def tube(points, r0, r1, col, sides=4):
    base = len(fol_v)
    for j, p in enumerate(points):
        k = j / (len(points) - 1); r = r0 + (r1 - r0) * k
        d = (points[min(j + 1, len(points) - 1)] - points[max(j - 1, 0)]).normalized()
        u = d.orthogonal().normalized(); v2 = d.cross(u)
        for s in range(sides):
            an = TAU * s / sides
            fol_v.append(tuple(p + (u * math.cos(an) + v2 * math.sin(an)) * r)); fol_c.append(col)
    for j in range(len(points) - 1):
        for s in range(sides):
            a = base + j * sides + s; b = base + j * sides + (s + 1) % sides
            fol_f.append((a, b, b + sides, a + sides))
def blob(c, rx, rz, col, rot=0.0):
    base = len(fol_v)
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    sd = random.random() * 50
    for v in bm.verts:
        q = v.co.copy()
        if q.z < 0: q.z *= 0.35          # flat underside sits on the rock
        x, y = q.x * math.cos(rot) - q.y * math.sin(rot), q.x * math.sin(rot) + q.y * math.cos(rot)
        jit = 0.8 + 0.4 * (noise.noise(Vector((q.x * 1.6 + sd, q.y * 1.6, q.z * 1.6))) * 0.5 + 0.5)
        fol_v.append((c.x + x * rx * jit, c.y + y * rx * jit, c.z + q.z * rz * jit)); fol_c.append(col)
    for f in bm.faces: fol_f.append(tuple(base + v.index for v in f.verts))
    bm.free()
def blade(root, a, L, col):
    """a drooping grass blade: leaves the lip outwards, curls down (two-sided quad strip)"""
    base = len(fol_v); ox, oy = math.cos(a), math.sin(a); tx, ty = -oy, ox
    w = 0.09 + random.random() * 0.07; tw = (random.random() - 0.5) * 0.5
    for j in range(4):
        k = j / 3; out = 0.28 * math.sin(k * 1.4) + 0.1; c = root + Vector((ox * out + tx * tw * k, oy * out + ty * tw * k, -L * k * k * 0.9 + 0.05 * k))
        ww = w * (1 - 0.85 * k)
        fol_v.append(tuple(c + Vector((tx, ty, 0)) * ww)); fol_v.append(tuple(c - Vector((tx, ty, 0)) * ww)); fol_c.extend([col, col * 0.85])
        if j: q = base + (j - 1) * 2; fol_f.append((q, q + 1, q + 3, q + 2))
def leaf(c, a, L, col):
    """small pointed leaf (diamond), tilted outwards and down"""
    base = len(fol_v); ox, oy = math.cos(a), math.sin(a); tx, ty = -oy, ox
    tipp = c + Vector((ox * L, oy * L, -L * 0.5)); mid = c + Vector((ox * L * 0.45, oy * L * 0.45, -L * 0.15))
    for v in (c, mid + Vector((tx, ty, 0)) * L * 0.32, tipp, mid - Vector((tx, ty, 0)) * L * 0.32): fol_v.append(tuple(v)); fol_c.append(col)
    fol_f.append((base, base + 1, base + 2, base + 3))
def shade(c, amt=0.12): return c * (1 - amt + 2 * amt * random.random())

def near_exit(a): return any(abs(math.atan2(math.sin(a - ca), math.cos(a - ca))) < 0.1 for ca in chan)
LEAF = [hexc('#4E7A2E'), hexc('#5F8C35'), hexc('#6E9B3C'), hexc('#3F6A28')]
n = len(coast)
for i in range(0, n):
    a = math.atan2(coast[i].y, coast[i].x)
    if near_exit(a): continue
    top = coast[i]
    # roots creeping down the soil band, hugging the rock
    if random.random() < 0.55:
        pts = []; z = top.z - 0.3; wob = random.random() * 10
        for j in range(9):
            s = surface(a + 0.004 * math.sin(wob + j), z)
            if not s: break
            pts.append(s + Vector((math.cos(a), math.sin(a), 0)) * 0.08)
            z -= 0.35 + random.random() * 0.45
        if len(pts) > 2: tube(pts, 0.09 + random.random() * 0.05, 0.015, shade(ROOTC))
    # free-hanging vines with leaf clusters
    if random.random() < 0.28:
        s = surface(a, top.z - 0.5 - random.random() * 1.2)
        if s:
            L = 1.5 + random.random() * 5.5; pts = []; sway = (random.random() - 0.5) * 0.6
            o = s + Vector((math.cos(a), math.sin(a), 0)) * 0.25
            for j in range(8):
                k = j / 7
                pts.append(o + Vector((math.cos(a) * 0.35 * k + -math.sin(a) * sway * k * k, math.sin(a) * 0.35 * k + math.cos(a) * sway * k * k, -L * k)))
            tube(pts, 0.035, 0.018, shade(LEAF[3]))
            for j in range(1, 8):
                for _ in range(2):
                    leaf(pts[j] + Vector((random.random() - 0.5, random.random() - 0.5, 0)) * 0.12, a + (random.random() - 0.5) * 2.4, 0.16 + random.random() * 0.1, shade(random.choice(LEAF)))
    # drooping grass fringe over the lip: the meadow spills over the edge
    for b_ in range(3):
        aa = a + (b_ / 3) * TAU / n
        s = surface(aa, top.z - 0.12)
        if s: blade(s - Vector((math.cos(aa), math.sin(aa), 0)) * 0.15, aa, 0.35 + random.random() * 0.75, shade(GRASS.lerp(MOSS, random.random() * 0.6), 0.1))
# moss cushions on upward-facing ledges in the upper cliff
dg = bpy.context.evaluated_depsgraph_get()
for v in body.data.vertices:
    p = v.co
    if v.normal.z > 0.45 and top_z_main(p) - p.z > 2 and top_z_main(p) - p.z < 18 and random.random() < 0.35:
        blob(p + v.normal * 0.02, 0.22 + random.random() * 0.3, 0.12, shade(MOSS2 if random.random() < 0.5 else MOSS), random.random() * TAU)
me = bpy.data.meshes.new('island_foliage'); me.from_pydata(fol_v, [], fol_f); me.update()
ca_ = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT'); me.color_attributes.active_color = ca_
for i, c in enumerate(fol_c): ca_.data[i].color = (c.x, c.y, c.z, 1)
fol = bpy.data.objects.new('island_foliage', me); scene.collection.objects.link(fol)
for poly in me.polygons: poly.use_smooth = True

# ------------------------------------------------------------------ distant island variants (unit ~10 m)
def variant(name, seed, elong=1.0, spire=False, lobes=0.0):
    N = 96; top = []
    def rad(a):
        r = 10 * (0.82 + 0.16 * noise.noise(Vector((math.cos(a) * 1.4 + seed, math.sin(a) * 1.4, 0.3))) + 0.08 * noise.noise(Vector((math.cos(a) * 3 + seed, math.sin(a) * 3, 2))))
        r *= 1 + lobes * math.cos(2 * a) ** 2
        return r
    def h(x, y):
        d = math.hypot(x / elong, y) / 10
        if spire: return 2 + 22 * max(0.0, 1 - d * 1.1) ** 1.7 + 0.6 * noise.noise(Vector((x * 0.3, y * 0.3, seed)))
        return 1.4 * (1 - d * d) + 0.4 * noise.noise(Vector((x * 0.25, y * 0.25, seed)))
    for i in range(N):
        a = TAU * i / N; r = rad(a); x, y = math.cos(a) * r * elong, math.sin(a) * r
        top.append(Vector((x, y, h(x, y))))
    o, _ = build_body(name, top, (0.0, 0.0), lambda a, p: (24 if spire else 17) + 4 * noise.noise(Vector((math.cos(a) * 2 + seed, math.sin(a) * 2, 1))), 0.25, (), seed)
    # cap: concentric rings to the centre
    me = o.data; bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    ring = [bm.verts[i] for i in range(N)]
    for k in range(1, 6):
        f = 1 - k / 6.0
        new = []
        for i in range(N):
            a = TAU * i / N; r = rad(a) * f; x, y = math.cos(a) * r * elong, math.sin(a) * r
            new.append(bm.verts.new((x, y, h(x, y))))
        for i in range(N): bm.faces.new((ring[i], ring[(i + 1) % N], new[(i + 1) % N], new[i]))
        ring = new
    c = bm.verts.new((0, 0, h(0, 0)))
    for i in range(N): bm.faces.new((ring[i], ring[(i + 1) % N], c))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free(); me.update()
    def top_z(p):
        a = math.atan2(p.y, p.x / elong); r = math.hypot(p.x / elong, p.y)
        return h(p.x, p.y) if r <= rad(a) + 0.2 else top[int(round((a / TAU) % 1 * N)) % N].z
    paint(o, top_z, 0.25, seed)
    if spire:  # rocky spire flanks with a grassy crown and foot
        attr = me.color_attributes['Col']
        for v in me.vertices:
            r = math.hypot(v.co.x / elong, v.co.y) / 10
            if v.co.z > 3 and 0.2 < r < 0.85 and v.normal.z < 0.8:
                q = v.co * 0.3; cc = ROCKS[int(v.co.z / 2) % len(ROCKS)].lerp(MOSS, 0.3 * (noise.noise(q) * 0.5 + 0.5))
                attr.data[v.index].color = (cc.x, cc.y, cc.z, 1)
    finish(o, 0.5)
    return o
variant('isle_a', 3.0)
variant('isle_b', 11.0, elong=1.45, lobes=0.18)
variant('isle_spire', 23.0, spire=True)

# ------------------------------------------------------------------ export
for x in scene.objects: x.select_set(True)
bpy.context.view_layer.objects.active = body
kw = dict(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_animations=False, export_materials='NONE')
try: bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE')
except TypeError: bpy.ops.export_scene.gltf(**kw)
tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == 'MESH'}
print('SKY ISLAND EXPORTED', OUT, os.path.getsize(OUT) // 1024, 'KB', tris)
