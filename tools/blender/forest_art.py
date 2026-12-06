# Hidden Hoard: hand-tuned stylized art pass (trees + abandoned-forest storytelling props).
# exec'd by build_world.py AFTER world_props.py, so every function here overrides the older,
# primitive version while keeping the exact mesh names the game instances (canopy_N, trunk_N,
# prop_*, landmark_*). Style: low-poly faceted, flat-shaded, vertex-coloured, chunky silhouettes.
import math
import random

import bmesh
from mathutils import Matrix, Vector

# ------------------------------------------------------------------ palette (shared, desaturated slightly for cohesion)
BARK_D, BARK_M, BARK_L = srgb(0x4E3222), srgb(0x6B4530), srgb(0x8A5E3E)
WOOD_D, WOOD_M, WOOD_L = srgb(0x5C3D27), srgb(0x8A5F3A), srgb(0xAE7C4A)
WOOD_GREY = srgb(0x8C7B66)          # sun-bleached, old planks
SHINGLE, SHINGLE2 = srgb(0x7E4A36), srgb(0x5F3A2C)
ST_L, ST_M, ST_D = srgb(0xB8B2A4), srgb(0x948F84), srgb(0x6E6A63)
MOSS_L, MOSS_D = srgb(0x86A93B), srgb(0x5C8130)
IRON_D, RUST = srgb(0x3A3634), srgb(0x8A4E2C)
GOLD_L, GOLD_D = srgb(0xFFD15A), srgb(0xD89A2A)
BONE_L, BONE_D = srgb(0xEDE5CC), srgb(0xBDB297)
VOID = srgb(0x120E0C)
ROPE = srgb(0xB79C6A)
CLOTH_L, CLOTH_R = srgb(0xD8C7A0), srgb(0xA83A30)
GLOW = srgb(0xFFE29A)


# ------------------------------------------------------------------ core helpers
def _paint(tmp, fn):
    c2 = tmp.loops.layers.float_color.new('Col')
    for f in tmp.faces:
        f.smooth = False
        rgb = fn(f)
        for lp in f.loops:
            lp[c2] = (*rgb, 1)
    return c2


def hull(bm, col, pts, rgb, lo=0.62, hi=1.08, zr=None, var=0.05, seed=0, tint=None):
    """convex hull of points -> one faceted chunk (rocks, foliage, stones). tint(f)->rgb overrides."""
    tmp = bmesh.new()
    vs = [tmp.verts.new(p) for p in pts]
    bmesh.ops.convex_hull(tmp, input=vs)
    bmesh.ops.delete(tmp, geom=[v for v in tmp.verts if not v.link_faces], context='VERTS')
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces[:])
    rnd = random.Random(seed)
    zs = [v.co.z for v in tmp.verts] or [0]
    z0, z1 = zr if zr else (min(zs), max(zs) + 1e-4)

    def fn(f):
        if tint:
            return tint(f, rnd)
        up = f.normal.z
        k = lo + (hi - lo) * (0.5 * max(0.0, up) + 0.5 * smooth(z0, z1, f.calc_center_median().z)) + rnd.uniform(-var, var)
        k *= 0.82 if up < -0.3 else 1.0
        return [min(1.0, c * k) for c in rgb]
    _paint(tmp, fn)
    merge(bm, tmp, col)


def blob_pts(center, r, sc=(1, 1, 1), n=18, seed=0, flat=0.0, rough=0.18):
    """random points on a squashed sphere; flat>0 slices the underside flat (stylized foliage/rock)"""
    rnd = random.Random(seed)
    pts = []
    ga = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n
        rr = math.sqrt(1 - y * y)
        a = i * ga + rnd.uniform(-0.3, 0.3)
        d = Vector((math.cos(a) * rr, math.sin(a) * rr, y))
        d *= 1 + rnd.uniform(-rough, rough)
        p = Vector((d.x * sc[0], d.y * sc[1], d.z * sc[2])) * r
        if flat and p.z < -r * sc[2] * flat:
            p.z = -r * sc[2] * flat
        pts.append(Vector(center) + p)
    return pts


def box(bm, col, c, s, rgb, rz=0.0, rx=0.0, ry=0.0, lo=0.68, var=0.04, seed=0, taper=0.0):
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    bmesh.ops.scale(tmp, vec=Vector(s), verts=tmp.verts)
    if taper:
        for v in tmp.verts:
            if v.co.z > 0:
                v.co.x *= 1 - taper
                v.co.y *= 1 - taper
    R = Matrix.Rotation(rz, 3, 'Z') @ Matrix.Rotation(ry, 3, 'Y') @ Matrix.Rotation(rx, 3, 'X')
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=R)
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector(c))
    rnd = random.Random(seed)
    zc, hz = c[2], max(s) / 2 + 0.01

    def fn(f):
        up = f.normal.z
        k = lo + (1.06 - lo) * (0.55 * max(0.0, up) + 0.45 * smooth(zc - hz, zc + hz, f.calc_center_median().z)) + rnd.uniform(-var, var)
        return [min(1.0, x * k) for x in rgb]
    _paint(tmp, fn)
    merge(bm, tmp, col)


def limb(bm, col, a, b, r0, r1, rgb, segs=6, seed=0, lo=0.6):
    tmp = bmesh.new()
    a, b = Vector(a), Vector(b)
    d = b - a
    bmesh.ops.create_cone(tmp, cap_ends=True, segments=segs, radius1=r0, radius2=r1, depth=max(d.length, 1e-3))
    rot = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(tmp, matrix=Matrix.Translation((a + b) / 2) @ rot, verts=tmp.verts)
    rnd = random.Random(seed)

    def fn(f):
        n = f.normal
        k = lo + (1.02 - lo) * (0.5 + 0.5 * (0.6 * n.z + 0.4 * (-n.y * 0.5 + n.x * 0.5))) + rnd.uniform(-0.05, 0.05)
        return [min(1.0, x * k) for x in rgb]
    _paint(tmp, fn)
    merge(bm, tmp, col)


def bent_limb(bm, col, pts, r0, r1, rgb, segs=6, seed=0):
    """a chain of tapered segments through pts (gnarled trunks, branches, roots, ribs)"""
    n = len(pts) - 1
    for i in range(n):
        ra = r0 + (r1 - r0) * i / n
        rb = r0 + (r1 - r0) * (i + 1) / n
        limb(bm, col, pts[i], pts[i + 1], ra * 1.04, rb, rgb, segs=segs, seed=seed + i)


def disc(bm, col, c, r, h, rgb, segs=10, axis='Z', rot=0.0, lo=0.75, r_top=None):
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, segments=segs, radius1=r, radius2=r if r_top is None else r_top, depth=h)
    if axis == 'X':
        bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
    elif axis == 'Y':
        bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(rot, 3, 'Z'))
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector(c))

    def fn(f):
        k = lo + (1.05 - lo) * (0.5 + 0.5 * f.normal.z)
        return [min(1.0, x * k) for x in rgb]
    _paint(tmp, fn)
    merge(bm, tmp, col)


def stone(bm, col, c, r, sc=(1, 1, 0.75), rgb=None, seed=0, n=14, flat=0.55):
    rgb = rgb or (ST_M if seed % 3 else ST_L)
    hull(bm, col, blob_pts(c, r, sc, n=n, seed=seed, flat=flat, rough=0.22), rgb, lo=0.58, hi=1.08, seed=seed)


def moss_cap(bm, col, c, r, sc=(1, 1, 0.3), seed=0):
    hull(bm, col, blob_pts(c, r, sc, n=12, seed=seed + 50, flat=0.2), MOSS_L if seed % 2 else MOSS_D, lo=0.75, hi=1.1, seed=seed)


def plank(bm, col, c, length, w=0.22, t=0.06, rgb=WOOD_M, rz=0.0, rx=0.0, ry=0.0, seed=0):
    """a slightly irregular plank: tone and tilt jitter make wood read hand-made"""
    rnd = random.Random(seed)
    tone = [x * rnd.uniform(0.86, 1.08) for x in rgb]
    box(bm, col, c, (w, length, t), tone, rz=rz + rnd.uniform(-0.03, 0.03), rx=rx, ry=ry + rnd.uniform(-0.02, 0.02), seed=seed)


# override the older icosphere rock everywhere (cave, campfire ring, rubble, pillars...)
def rock_lump(bm, col, center, r, sc=(1, 1, 0.8), rgb=None, seed=0, sub=1):
    stone(bm, col, center, r, sc, rgb or ROCKC, seed=seed, n=12 + 4 * sub, flat=0.35)


# ------------------------------------------------------------------ TREES
# Foliage = convex-hull "gems" (angular triangular facets, flat underside), arranged per species.
# Vertex colour stays near-neutral so the game's per-tree tint (green / autumn groups) carries,
# but it adds a controlled warm-top / cool-underside shift plus per-cluster value variation.
def leaf_tint(z0, z1, cluster_k):
    def fn(f, rnd):
        n = f.normal
        h = smooth(z0, z1, f.calc_center_median().z)
        # key light from the game's sun side (-x, +y in Blender ~ upper left), soft wrap
        sun = max(0.0, 0.55 * n.z + 0.35 * (-n.x) + 0.25 * n.y)
        k = 0.5 + 0.38 * sun + 0.2 * h
        k *= cluster_k * rnd.uniform(0.95, 1.05)
        if n.z < -0.35:
            k *= 0.7           # dark flat underside
        k = max(0.3, min(1.08, k))
        warm = 0.06 * sun      # sunlit facets drift warm/yellow, shaded ones cool
        return [min(1.0, k * (1 + warm)), min(1.0, k * (1 + warm * 0.6)), min(1.0, k * (0.9 + 0.12 * (1 - sun)))]
    return fn


def leaf_gem(bm, col, center, r, sc, seed, n=14, flat=0.45, zr=(1.5, 5.5), k=1.0):
    # few points + low roughness = large, clean triangular facets (crafted, not noisy)
    hull(bm, col, blob_pts(center, r, sc, n=n, seed=seed, flat=flat, rough=0.1), None, seed=seed, tint=leaf_tint(*zr, k))


# species spec: list of (center, radius, scale); branch anchor = trunk top
def tree_spec(v):
    if v == 0:   # broad oak: heavy crown of 6 chunky gems
        return [((0, 0, 3.4), 1.35, (1.15, 1.15, 0.78)), ((1.25, 0.35, 2.9), 0.95, (1.1, 1.1, 0.72)),
                ((-1.15, -0.45, 3.0), 1.0, (1.1, 1.1, 0.72)), ((0.25, 1.15, 2.8), 0.85, (1.1, 1.1, 0.72)),
                ((-0.35, -1.1, 2.75), 0.82, (1.1, 1.1, 0.72)), ((0.1, 0.1, 4.25), 0.85, (1, 1, 0.8))]
    if v == 1:   # tall poplar spire: narrow stacked gems tapering up
        return [((0, 0, 2.3), 0.95, (1, 1, 0.9)), ((0.1, 0.05, 3.25), 0.88, (0.95, 0.95, 1.0)),
                ((-0.05, 0.0, 4.2), 0.72, (0.9, 0.9, 1.1)), ((0.0, 0.05, 5.05), 0.48, (0.85, 0.85, 1.3))]
    if v == 2:   # umbrella acacia: flat wide pads high on a forked trunk
        return [((0.1, 0, 3.7), 1.5, (1.35, 1.35, 0.42)), ((1.55, 0.4, 3.3), 0.95, (1.3, 1.3, 0.45)),
                ((-1.5, -0.35, 3.35), 1.0, (1.3, 1.3, 0.45)), ((0.2, -1.4, 3.2), 0.8, (1.3, 1.3, 0.45)),
                ((-0.3, 1.35, 3.25), 0.8, (1.3, 1.3, 0.45))]
    if v == 3:   # layered pagoda tree: three flat tiers shrinking upward
        return [((0, 0, 2.2), 1.45, (1.2, 1.2, 0.42)), ((0.1, 0.05, 3.15), 1.1, (1.15, 1.15, 0.45)),
                ((0.0, 0.0, 4.0), 0.78, (1.1, 1.1, 0.5)), ((0.05, 0.0, 4.65), 0.42, (1, 1, 0.75))]
    # v == 4: windswept, leaning crown with a trailing side cluster
    return [((0.9, 0.2, 3.1), 1.15, (1.2, 1.0, 0.72)), ((1.95, 0.55, 2.7), 0.8, (1.15, 1.0, 0.65)),
            ((-0.35, -0.25, 2.65), 0.72, (1.1, 1.0, 0.7)), ((1.2, -0.75, 3.7), 0.66, (1, 1, 0.8))]


def make_canopy_faceted(v, coll, far=False):
    rnd = random.Random(1900 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    spec = tree_spec(v)
    if far:
        spec = sorted(spec, key=lambda c: -c[1])[:3]
    zr = (min(c[0][2] for c in spec) - 1.0, max(c[0][2] for c in spec) + 1.0)
    for i, (c, r, sc) in enumerate(spec):
        ck = rnd.uniform(0.9, 1.06)
        leaf_gem(bm, col, c, r, sc, seed=v * 100 + i, n=10 if far else 15, flat=0.5, zr=zr, k=ck)
        if far:
            continue
        # 2-3 smaller sharp tufts on the rim break the silhouette into points, not bubbles
        if r > 0.8:  # one pointed rim tuft breaks the outline into a crisp peak
            a = rnd.uniform(0, math.tau)
            off = Vector((math.cos(a) * sc[0], math.sin(a) * sc[1], 0.15 * sc[2])) * r * 0.9
            leaf_gem(bm, col, Vector(c) + off, r * 0.42, (sc[0] * 0.9, sc[1] * 0.9, sc[2] * 1.3), seed=v * 100 + i * 10 + 5, n=8, flat=0.4, zr=zr, k=ck * 0.96)
    return bm_to_obj(bm, f'canopy_far_{v}' if far else f'canopy_{v}', coll)


def make_trunk_faceted(v, coll):
    rnd = random.Random(2950 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    spec = tree_spec(v)
    main = Vector(spec[0][0])
    lean = Vector((main.x * 0.55, main.y * 0.55, 0))
    top_z = main.z - spec[0][1] * spec[0][2][2] * 0.4
    if v == 2:
        top_z = 2.4    # acacia forks low
    # gnarled main trunk: 5 joints with a slight S bend toward the crown
    pts = []
    for i in range(6):
        t = i / 5
        wob = Vector((math.sin(t * 3.1 + v) * 0.12, math.cos(t * 2.3 + v) * 0.1, 0)) * (1 - t)
        pts.append(Vector((0, 0, -0.15 + t * (top_z + 0.15))) + lean * (t ** 1.6) + wob)
    r0 = 0.3 if v != 1 else 0.24
    bent_limb(bm, col, pts, r0, 0.14, BARK_M, segs=7, seed=v)
    # bark ridges: thin darker strips spiral up the lower trunk
    for i in range(4):
        a = i * math.tau / 4 + v
        limb(bm, col, (math.cos(a) * r0 * 0.9, math.sin(a) * r0 * 0.9, 0.0),
             (math.cos(a + 0.5) * 0.16 + pts[3].x, math.sin(a + 0.5) * 0.16 + pts[3].y, pts[3].z), 0.06, 0.03, BARK_D, segs=4, seed=i)
    # root flare: 5 buttress roots that bend into the ground
    for i in range(5):
        a = i * math.tau / 5 + rnd.uniform(-0.25, 0.25) + v
        L = rnd.uniform(0.55, 0.85)
        bent_limb(bm, col, [Vector((0, 0, 0.45)), Vector((math.cos(a) * L * 0.55, math.sin(a) * L * 0.55, 0.15)),
                            Vector((math.cos(a) * L, math.sin(a) * L, -0.08))], 0.15, 0.04, BARK_L if i % 2 else BARK_M, segs=5, seed=i)
    # branches: from the trunk into every cluster, each forking once; visible under the flat leaf undersides
    top = pts[-1]
    for i, (c, r, sc) in enumerate(spec[1:] if v not in (1,) else spec[:2]):
        c = Vector(c)
        base = pts[2 + (i % 3)] if v != 2 else top
        mid = base.lerp(c, 0.55) + Vector((0, 0, -0.15))
        end = c - Vector((0, 0, r * sc[2] * 0.25))
        bent_limb(bm, col, [base, mid, end], 0.13, 0.05, BARK_M, segs=5, seed=10 + i)
        side = (end - mid).cross(Vector((0, 0, 1))).normalized() * r * 0.5
        limb(bm, col, mid.lerp(end, 0.4), end + side + Vector((0, 0, 0.1)), 0.05, 0.02, BARK_L, segs=4, seed=20 + i)
    # a few bare twigs poking out under the crown add detail at gameplay distance
    for i in range(3):
        a = rnd.uniform(0, math.tau)
        b0 = pts[3] if len(pts) > 3 else top
        limb(bm, col, b0, b0 + Vector((math.cos(a) * 0.7, math.sin(a) * 0.7, 0.45)), 0.04, 0.012, BARK_D, segs=4, seed=30 + i)
    if v == 0:  # knot hole on the oak
        disc(bm, col, (pts[2].x + 0.0, pts[2].y - r0 * 0.85, pts[2].z), 0.1, 0.06, VOID, segs=6, axis='Y')
    return bm_to_obj(bm, f'trunk_{v}', coll)


def make_pine(v, coll):
    """faceted fir: stacked jagged star skirts (not smooth cones), slight lean, visible trunk"""
    rnd = random.Random(3700 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    bent_limb(bm, col, [Vector((0, 0, -0.1)), Vector((0.03, 0, 1.2)), Vector((0.08, 0.02, 3.5))], 0.2, 0.06, BARK_M, segs=6, seed=v)
    for i in range(4):
        a = i * math.tau / 4 + 0.3
        limb(bm, col, (0, 0, 0.3), (math.cos(a) * 0.5, math.sin(a) * 0.5, -0.06), 0.1, 0.03, BARK_D, segs=4, seed=i)
    tiers = [(0.9, 1.35, 1.25), (1.75, 1.1, 1.15), (2.55, 0.85, 1.05), (3.3, 0.58, 0.95), (3.95, 0.34, 0.85)] if v == 0 else \
            [(1.0, 1.05, 1.35), (1.85, 0.9, 1.25), (2.7, 0.74, 1.15), (3.5, 0.56, 1.05), (4.25, 0.38, 0.95), (4.85, 0.2, 0.7)]
    z1 = tiers[-1][0] + tiers[-1][2]
    for i, (z, r, h) in enumerate(tiers):
        pts = []
        spikes = 7 + (i % 2)
        rot = rnd.uniform(0, math.tau)
        for k in range(spikes * 2):
            a = rot + k * math.pi / spikes
            rr = r * (1.0 if k % 2 == 0 else 0.62) * rnd.uniform(0.92, 1.06)
            dz = -rnd.uniform(0.04, 0.16) if k % 2 == 0 else 0.08
            pts.append(Vector((math.cos(a) * rr, math.sin(a) * rr, z + dz)))
        pts.append(Vector((rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05), z + h)))
        pts.append(Vector((0, 0, z + 0.12)))
        hull(bm, col, pts, None, seed=v * 50 + i, tint=leaf_tint(0.5, z1, 1.0 - 0.04 * (len(tiers) - i)))
    # pines keep their own dark-green colour (not tinted by the game): multiply the neutral shading
    cl = bm.loops.layers.float_color.get('Col')
    G = srgb(0x2F7A45)
    for f in bm.faces:
        for lp in f.loops:
            c = lp[cl]
            if abs(c[0] - c[2]) < 0.2 and c[1] > 0.25 and f.calc_center_median().z > 0.8:
                lp[cl] = (c[0] * G[0] * 1.5, c[1] * G[1] * 1.45, c[2] * G[2] * 1.4, 1)
    return bm_to_obj(bm, f'pine_{v}', coll)


def make_bush(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(801)
    for i in range(5):
        a = i * math.tau / 5 + rnd.uniform(-0.3, 0.3)
        d = 0.0 if i == 0 else 0.35
        leaf_gem(bm, col, (math.cos(a) * d, math.sin(a) * d, 0.42 + (0.15 if i == 0 else 0)), 0.45 if i == 0 else 0.33,
                 (1.1, 1.1, 0.8), seed=800 + i, n=14, flat=0.55, zr=(0.0, 1.0), k=rnd.uniform(0.92, 1.05))
    return bm_to_obj(bm, 'bush_0', coll)


# ------------------------------------------------------------------ STORYTELLING PROPS
def make_cottage(coll):
    """damaged woodcutter's cottage: stone footing, timber frame, a caved-in roof, boarded window, door off a hinge"""
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(61)
    W, D = 4.4, 3.6
    # stone footing: individual faceted stones in a ring
    for i in range(26):
        t = i / 26
        per = 2 * (W + D)
        s = t * per
        if s < W: x, y = -W / 2 + s, -D / 2
        elif s < W + D: x, y = W / 2, -D / 2 + (s - W)
        elif s < 2 * W + D: x, y = W / 2 - (s - W - D), D / 2
        else: x, y = -W / 2, D / 2 - (s - 2 * W - D)
        stone(bm, col, (x, y, 0.22), 0.36, (1.1, 1.0, 0.8), seed=i, n=12)
    box(bm, col, (0, 0, 0.32), (W - 0.2, D - 0.2, 0.18), WOOD_D)                       # floor
    # corner posts + top beams (timber frame)
    for x in (-W / 2, W / 2):
        for y in (-D / 2, D / 2):
            box(bm, col, (x, y, 1.55), (0.24, 0.24, 2.5), WOOD_D, seed=int(x + y * 3))
    for y in (-D / 2, D / 2):
        box(bm, col, (0, y, 2.8), (W + 0.3, 0.22, 0.22), WOOD_D)
    for x in (-W / 2, W / 2):
        box(bm, col, (x, 0, 2.8), (0.22, D + 0.3, 0.22), WOOD_D)
    # walls: vertical planks with gaps; the right wall has a broken-out section
    def wall(axis, fixed, span, n, broken=()):
        for i in range(n):
            u = -span / 2 + (i + 0.5) * span / n
            h = 2.3
            if i in broken:
                h = rnd.uniform(0.5, 1.2)
            c = (u, fixed, 0.42 + h / 2) if axis == 'x' else (fixed, u, 0.42 + h / 2)
            sz = (span / n - 0.035, 0.1, h) if axis == 'x' else (0.1, span / n - 0.035, h)
            tone = WOOD_GREY if rnd.random() < 0.25 else (WOOD_M if i % 2 else WOOD_L)
            box(bm, col, c, sz, [t * rnd.uniform(0.88, 1.05) for t in tone], rz=0, seed=i + int(fixed * 10))
    door_i = (6, 7)
    for i in range(14):  # front wall (-y) with a door gap and a window
        if i in door_i:
            continue
        u = -W / 2 + (i + 0.5) * W / 14
        lowh, gap = (0.42, None)
        if 1 <= i <= 3:  # window hole between 1.3 and 2.0
            box(bm, col, (u, -D / 2, 0.42 + 0.44), (W / 14 - 0.035, 0.1, 0.88), WOOD_M if i % 2 else WOOD_L, seed=i)
            box(bm, col, (u, -D / 2, 2.42), (W / 14 - 0.035, 0.1, 0.5), WOOD_M if i % 2 else WOOD_L, seed=i + 3)
            continue
        box(bm, col, (u, -D / 2, 0.42 + 1.15), (W / 14 - 0.035, 0.1, 2.3), [t * rnd.uniform(0.88, 1.05) for t in (WOOD_M if i % 2 else WOOD_L)], seed=i)
    box(bm, col, (-W / 2 + 2 * W / 14 + 0.0, -D / 2 - 0.02, 1.66), (0.95, 0.06, 0.62), VOID, lo=1.0)  # dark window
    for k, rz in enumerate((0.25, -0.3)):                                              # boards nailed across it
        box(bm, col, (-W / 2 + 2 * W / 14, -D / 2 - 0.09, 1.66), (1.15, 0.05, 0.13), WOOD_GREY, ry=rz, rz=0, seed=40 + k)
    box(bm, col, (-0.0, -D / 2 - 0.01, 1.55), (0.68, 0.05, 2.2), VOID, lo=1.0)         # dark doorway
    box(bm, col, (0.55, -D / 2 - 0.42, 1.25), (0.08, 0.66, 1.9), WOOD_D, rz=-0.9, ry=0.12, seed=41)  # door hanging off one hinge
    wall('x', D / 2, W, 14)
    wall('y', -W / 2, D, 12)
    wall('y', W / 2, D, 12, broken=(4, 5, 6, 7))
    # gable ends (triangles of stacked planks)
    for x in (-W / 2, W / 2):
        for j in range(5):
            wj = D * (1 - (j + 0.5) / 5.5)
            box(bm, col, (x, 0, 2.95 + j * 0.25), (0.1, wj, 0.24), WOOD_L if j % 2 else WOOD_M, seed=60 + j)
    # roof: rows of overlapping shingles on two slopes; the right/back slope caves in
    pitch = 0.62
    ridge_z = 4.25
    for s in (-1, 1):
        rows = 7
        for r in range(rows):
            t = (r + 0.5) / rows
            y = s * t * (D / 2 + 0.45)
            z = ridge_z - t * (D / 2 + 0.45) * math.tan(pitch)
            for k in range(9):
                x = -W / 2 - 0.3 + (k + 0.5) * (W + 0.6) / 9
                hole = s > 0 and 2 <= r <= 5 and 4 <= k <= 7 and not (r == 2 and k == 4)
                if hole:
                    continue
                sag = 0.0
                if s > 0 and 1 <= r <= 6 and 3 <= k <= 8:
                    sag = -0.12 * math.sin(math.pi * (k - 3) / 5)
                tone = SHINGLE if (r + k) % 3 else SHINGLE2
                box(bm, col, (x + rnd.uniform(-0.04, 0.04), y, z + sag), ((W + 0.6) / 9 + 0.04, (D / 2 + 0.45) / rows + 0.1, 0.07),
                    [c * rnd.uniform(0.85, 1.1) for c in tone], rx=-s * pitch + rnd.uniform(-0.05, 0.05), seed=r * 20 + k)
    box(bm, col, (0, 0, ridge_z + 0.05), (W + 0.7, 0.2, 0.18), WOOD_D)                 # ridge beam
    for k in range(3):                                                                 # snapped rafters poke through the hole
        x = 0.6 + k * 0.45
        box(bm, col, (x, 0.95, 3.55 - k * 0.08), (0.12, 1.6, 0.12), WOOD_D, rx=0.9 + k * 0.15, ry=0.2 * k, seed=70 + k)
    # chimney: stacked stones, top crumbled
    for j in range(7):
        rr = 0.36 if j < 5 else 0.3
        stone(bm, col, (-1.5 + (0.05 if j % 2 else -0.05), 1.0, 0.6 + j * 0.55), rr, (1.25, 1.2, 0.7), seed=100 + j, n=10, flat=0.5)
    moss_cap(bm, col, (-1.5, 1.0, 4.35), 0.3, seed=3)
    # debris: fallen shingles and planks, a rubble pile under the broken wall
    for k in range(6):
        plank(bm, col, (W / 2 + 0.6 + rnd.uniform(-0.3, 0.5), rnd.uniform(-1.2, 1.2), 0.08 + k * 0.03), rnd.uniform(0.9, 1.6),
              rgb=WOOD_GREY if k % 2 else WOOD_M, rz=rnd.uniform(0, 3), seed=200 + k)
    for k in range(5):
        stone(bm, col, (W / 2 + 0.4 + rnd.uniform(0, 0.9), rnd.uniform(-1.0, 1.0), 0.12), rnd.uniform(0.15, 0.28), seed=300 + k, n=9)
    # front step
    stone(bm, col, (0, -D / 2 - 0.45, 0.12), 0.45, (1.6, 0.8, 0.45), rgb=ST_L, seed=7)
    return bm_to_obj(bm, 'prop_cottage', coll)


def make_skeleton(coll):
    """remains of an adventurer: curved ribcage, skull with sockets, one arm reaching, rusty sword + satchel"""
    bm = bmesh.new()
    col = color_layer(bm)
    # skull: faceted cranium + jaw + dark sockets
    hull(bm, col, blob_pts((0, 0.68, 0.14), 0.15, (0.9, 1.05, 0.9), n=16, seed=1, flat=0.3), BONE_L, lo=0.75, hi=1.05, seed=1)
    box(bm, col, (0, 0.82, 0.07), (0.15, 0.06, 0.06), BONE_D, rx=0.3)
    for s in (-1, 1):
        hull(bm, col, blob_pts((s * 0.055, 0.8, 0.16), 0.035, (1, 0.6, 1), n=8, seed=2 + s), VOID, lo=1, hi=1, seed=3)
    # spine: alternating vertebrae
    for i in range(8):
        hull(bm, col, blob_pts((0, 0.48 - i * 0.075, 0.06), 0.04, (1.3, 0.8, 0.9), n=8, seed=10 + i), BONE_L if i % 2 else BONE_D, lo=0.8, seed=i)
    # ribcage: curved ribs arching up and around
    for i in range(5):
        y = 0.42 - i * 0.065
        w = 0.2 - i * 0.015
        for s in (-1, 1):
            bent_limb(bm, col, [Vector((0, y, 0.08)), Vector((s * w * 0.7, y - 0.01, 0.16)), Vector((s * w, y - 0.03, 0.09)),
                                Vector((s * w * 0.75, y - 0.05, 0.02))], 0.018, 0.012, BONE_L, segs=4, seed=i)
    # pelvis
    hull(bm, col, blob_pts((0, -0.14, 0.06), 0.12, (1.5, 0.7, 0.5), n=12, seed=20), BONE_D, lo=0.75, seed=20)
    # legs (one bent), arms (one reaching forward toward the treasure)
    bent_limb(bm, col, [Vector((0.09, -0.18, 0.05)), Vector((0.14, -0.55, 0.05)), Vector((0.1, -0.92, 0.04))], 0.028, 0.02, BONE_L, segs=4)
    bent_limb(bm, col, [Vector((-0.09, -0.18, 0.05)), Vector((-0.32, -0.45, 0.12)), Vector((-0.22, -0.78, 0.04))], 0.028, 0.02, BONE_L, segs=4)
    bent_limb(bm, col, [Vector((0.2, 0.42, 0.06)), Vector((0.42, 0.62, 0.05)), Vector((0.5, 0.95, 0.04))], 0.024, 0.017, BONE_L, segs=4)
    bent_limb(bm, col, [Vector((-0.2, 0.42, 0.06)), Vector((-0.42, 0.22, 0.05)), Vector((-0.38, -0.05, 0.04))], 0.024, 0.017, BONE_L, segs=4)
    for k in range(4):  # finger bones on the reaching hand
        limb(bm, col, (0.5, 0.95, 0.04), (0.47 + k * 0.025, 1.04, 0.03), 0.01, 0.006, BONE_D, segs=3)
    # rusty sword lying beside
    box(bm, col, (-0.55, 0.3, 0.03), (0.06, 0.85, 0.02), RUST, rz=0.25)
    box(bm, col, (-0.66, -0.12, 0.04), (0.24, 0.05, 0.04), IRON_D, rz=0.25)
    box(bm, col, (-0.69, -0.24, 0.04), (0.04, 0.2, 0.04), WOOD_D, rz=0.25)
    # leather satchel with a spilled coin
    hull(bm, col, blob_pts((0.45, -0.35, 0.1), 0.17, (1.2, 0.9, 0.6), n=12, seed=30, flat=0.6), srgb(0x6E4326), lo=0.7, seed=30)
    disc(bm, col, (0.68, -0.5, 0.012), 0.04, 0.012, GOLD_L, segs=8)
    disc(bm, col, (0.62, -0.58, 0.012), 0.04, 0.012, GOLD_D, segs=8)
    return bm_to_obj(bm, 'prop_skeleton', coll)


def make_chest(coll):
    """forgotten treasure chest: curved banded lid ajar, gold heaped inside, coins spilling out"""
    bm = bmesh.new()
    col = color_layer(bm)
    L, Wd, H = 1.0, 0.64, 0.5
    for i in range(4):  # body planks
        box(bm, col, (0, 0, 0.06 + i * 0.12 + 0.06), (L, Wd, 0.11), WOOD_M if i % 2 else WOOD_L, seed=i)
    for x in (-L / 2 + 0.06, L / 2 - 0.06, 0):  # iron bands
        box(bm, col, (x, 0, H / 2 + 0.01), (0.07, Wd + 0.03, H + 0.03), IRON_D, lo=0.8)
    for x in (-L / 2, L / 2):                    # corner caps
        for y in (-Wd / 2, Wd / 2):
            box(bm, col, (x, y, 0.06), (0.1, 0.1, 0.12), IRON_D)
    # gold mound inside + gems
    hull(bm, col, blob_pts((0, 0, H + 0.02), 0.42, (1.0, 0.65, 0.3), n=16, seed=5, flat=0.6), GOLD_L, lo=0.8, hi=1.12, seed=5)
    hull(bm, col, blob_pts((0.15, -0.05, H + 0.14), 0.06, (1, 1, 1.3), n=8, seed=6), srgb(0xE0304A), lo=0.9, hi=1.2)
    hull(bm, col, blob_pts((-0.2, 0.08, H + 0.12), 0.05, (1, 1, 1.3), n=8, seed=7), srgb(0x38C9E0), lo=0.9, hi=1.2)
    # curved lid: 6 plank segments around a hinge axis, opened back ~70°
    hinge = Vector((0, Wd / 2, H))
    open_a = 1.2
    for i in range(6):
        a0 = math.pi * i / 6
        am = a0 + math.pi / 12
        local = Vector((0, -Wd / 2 + Wd / 2 * (1 - math.cos(am)), Wd / 2 * math.sin(am) * 0.7))
        R = Matrix.Rotation(-open_a, 3, 'X')
        p = hinge + R @ (local - Vector((0, Wd / 2, 0)))
        box(bm, col, p, (L + 0.02, Wd / 6 + 0.02, 0.07), WOOD_M if i % 2 else WOOD_L, rx=-open_a - (am - math.pi / 2) * 0.7, seed=10 + i)
    for x in (-L / 2 + 0.06, L / 2 - 0.06):
        for i in range(6):
            am = math.pi * (i + 0.5) / 6
            local = Vector((x, -Wd / 2 + Wd / 2 * (1 - math.cos(am)), Wd / 2 * math.sin(am) * 0.7 + 0.01))
            p = hinge + Matrix.Rotation(-open_a, 3, 'X') @ (local - Vector((0, Wd / 2, 0)))
            box(bm, col, p, (0.08, Wd / 6 + 0.03, 0.08), IRON_D, rx=-open_a - (am - math.pi / 2) * 0.7)
    box(bm, col, (0, -Wd / 2 - 0.03, H - 0.08), (0.14, 0.05, 0.18), GOLD_D, lo=0.9)    # lock plate
    rnd = random.Random(9)
    for k in range(9):  # coins spilling onto the ground in front
        disc(bm, col, (rnd.uniform(-0.5, 0.4), -Wd / 2 - 0.15 - rnd.uniform(0, 0.5), 0.012 + 0.02 * (k % 3 == 0)), 0.045, 0.014,
             GOLD_L if k % 2 else GOLD_D, segs=8, rot=rnd.uniform(0, 3))
    return bm_to_obj(bm, 'prop_chest', coll)


def make_lantern_post(coll):
    """crooked post with a bracket arm and a hanging iron-cage lantern (glass centre kept at 0.66, 1.88)"""
    bm = bmesh.new()
    col = color_layer(bm)
    bent_limb(bm, col, [Vector((0, 0, -0.05)), Vector((0.03, 0.02, 1.2)), Vector((-0.02, 0.0, 2.45))], 0.09, 0.07, WOOD_D, segs=6)
    for i in range(3):
        a = i * math.tau / 3
        stone(bm, col, (math.cos(a) * 0.2, math.sin(a) * 0.2, 0.06), 0.13, seed=i, n=9)
    box(bm, col, (0.35, 0, 2.32), (0.8, 0.09, 0.09), WOOD_D)                           # bracket arm
    limb(bm, col, (0.05, 0, 1.95), (0.4, 0, 2.3), 0.035, 0.03, WOOD_D, segs=5)        # brace
    limb(bm, col, (0.66, 0, 2.28), (0.66, 0, 2.12), 0.012, 0.012, IRON_D, segs=4)      # chain
    # lantern: base plate, glowing glass, 4 cage bars, peaked cap with ring
    disc(bm, col, (0.66, 0, 1.68), 0.15, 0.05, IRON_D, segs=6)
    disc(bm, col, (0.66, 0, 1.88), 0.11, 0.34, GLOW, segs=6, lo=1.0)
    for k in range(6):
        a = k * math.tau / 6
        limb(bm, col, (0.66 + math.cos(a) * 0.13, math.sin(a) * 0.13, 1.7), (0.66 + math.cos(a) * 0.13, math.sin(a) * 0.13, 2.06), 0.012, 0.012, IRON_D, segs=3)
    disc(bm, col, (0.66, 0, 2.1), 0.17, 0.12, IRON_D, segs=6, r_top=0.03)
    disc(bm, col, (0.66, 0, 2.18), 0.04, 0.03, RUST, segs=6)
    # a scrap of old cloth tied on the post
    box(bm, col, (0.07, -0.06, 1.55), (0.14, 0.03, 0.32), CLOTH_R, ry=0.15)
    return bm_to_obj(bm, 'prop_lantern_post', coll)


def make_signboard(coll):
    """weathered crossroads sign: arrow boards (one snapped and hanging), skull warning carved"""
    bm = bmesh.new()
    col = color_layer(bm)
    bent_limb(bm, col, [Vector((0, 0, -0.05)), Vector((0.02, 0, 1.0)), Vector((0.06, 0.02, 2.0))], 0.08, 0.065, WOOD_D, segs=6)
    disc(bm, col, (0.06, 0.02, 2.04), 0.075, 0.08, WOOD_D, segs=6, r_top=0.02)
    def arrow(z, length, rz, tone, tilt=0.0):
        R = Matrix.Rotation(rz, 3, 'Z')
        c = Vector((0.02, 0, z)) + R @ Vector((length / 2, 0, 0))
        box(bm, col, c, (length, 0.06, 0.26), tone, rz=rz, ry=tilt, seed=int(z * 10))
        tip = Vector((0.02, 0, z)) + R @ Vector((length + 0.12, 0, 0))
        hull(bm, col, [tip, Vector((0.02, 0, z)) + R @ Vector((length - 0.02, 0.03, 0.17)), Vector((0.02, 0, z)) + R @ Vector((length - 0.02, -0.03, 0.17)),
                       Vector((0.02, 0, z)) + R @ Vector((length - 0.02, 0.03, -0.17)), Vector((0.02, 0, z)) + R @ Vector((length - 0.02, -0.03, -0.17))], tone, lo=0.75)
        box(bm, col, c + Vector((0, 0, 0.0)) + R @ Vector((0, -0.035, 0)), (length * 0.6, 0.015, 0.035), WOOD_D, rz=rz)  # carved line
    arrow(1.75, 0.9, 0.2, WOOD_L)
    arrow(1.42, 0.75, 2.9, WOOD_GREY)
    # snapped board hanging by one nail
    box(bm, col, (0.25, 0.05, 0.95), (0.7, 0.06, 0.24), WOOD_M, ry=1.1, rz=0.1)
    # warning plank at the base with a painted skull (pale circle + dark eyes)
    box(bm, col, (0.0, -0.12, 0.55), (0.5, 0.05, 0.42), WOOD_GREY, rx=-0.1)
    disc(bm, col, (0.0, -0.155, 0.6), 0.1, 0.02, BONE_L, segs=8, axis='Y', lo=1.0)
    for s in (-1, 1):
        disc(bm, col, (s * 0.035, -0.17, 0.61), 0.022, 0.02, VOID, segs=6, axis='Y', lo=1.0)
    for i in range(3):
        stone(bm, col, (math.cos(i * 2.1) * 0.22, math.sin(i * 2.1) * 0.22, 0.07), 0.13, seed=20 + i, n=9)
    return bm_to_obj(bm, 'prop_signboard', coll)


def make_cave(coll):
    """cave entrance: a hulking rock mass with a deep arched mouth (-Y), fangs of rock, moss and hanging roots"""
    bm = bmesh.new()
    col = color_layer(bm)
    # main massif: overlapping faceted boulders forming a hill with a gap at the front
    blocks = [((0, 1.1, 1.6), 2.3, (1.25, 1.0, 0.85), ST_M), ((-1.9, 0.0, 1.0), 1.3, (1, 1.05, 1.15), ST_D),
              ((1.95, 0.05, 1.1), 1.35, (1, 1.05, 1.2), ST_M), ((0, -0.15, 2.65), 1.25, (1.6, 0.9, 0.55), ST_L),
              ((-2.8, 1.0, 0.6), 0.95, (1, 1, 0.9), ST_D), ((2.9, 1.1, 0.55), 0.9, (1, 1, 0.9), ST_M),
              ((-1.2, 2.4, 2.2), 1.2, (1, 1, 1), ST_D), ((1.3, 2.3, 2.3), 1.1, (1, 1, 1), ST_M)]
    for i, (c, r, sc, rgb) in enumerate(blocks):
        stone(bm, col, c, r, sc, rgb=rgb, seed=40 + i, n=18, flat=0.6)
    # the mouth: a dark recess shaped like an arch, set into the gap between the side boulders
    pts = []
    for k in range(10):
        a = math.pi * k / 9
        pts += [Vector((math.cos(a) * 1.05, -0.95, 0.02 + math.sin(a) * 1.75)), Vector((math.cos(a) * 0.9, 0.6, 0.02 + math.sin(a) * 1.5))]
    hull(bm, col, pts, VOID, lo=1.0, hi=1.0, var=0)
    # rock fangs (stalactites) hanging over the mouth, and stalagmites at the lip
    for k in range(5):
        x = -0.7 + k * 0.35
        hull(bm, col, [Vector((x - 0.12, -1.05, 1.95 - 0.1 * (k % 2))), Vector((x + 0.12, -1.05, 1.95)), Vector((x, -0.85, 1.95)),
                       Vector((x + 0.02, -1.0, 1.45 - 0.2 * (k % 2)))], ST_D, lo=0.7)
    for x in (-0.95, 0.85):
        hull(bm, col, [Vector((x - 0.15, -1.1, 0)), Vector((x + 0.15, -1.1, 0)), Vector((x, -0.85, 0)), Vector((x, -1.05, 0.55))], ST_M, lo=0.7)
    # moss blankets on top
    for i, (c, r) in enumerate((((0, 0.6, 3.2), 0.95), ((-1.8, 0.2, 2.1), 0.6), ((1.9, 0.4, 2.3), 0.65), ((0, 1.8, 3.25), 0.8))):
        moss_cap(bm, col, c, r, (1.3, 1.1, 0.32), seed=i)
    # hanging roots / vines over the lip
    rnd = random.Random(8)
    for k in range(7):
        x = -1.0 + k * 0.33
        bent_limb(bm, col, [Vector((x, -1.0, 2.15)), Vector((x + rnd.uniform(-0.1, 0.1), -1.15, 1.7)), Vector((x + rnd.uniform(-0.15, 0.15), -1.12, 1.25 - rnd.uniform(0, 0.35)))],
                  0.035, 0.015, MOSS_D if k % 2 else BARK_D, segs=4)
    # scattered rubble at the entrance
    for k in range(6):
        stone(bm, col, (rnd.uniform(-1.8, 1.8), -1.6 - rnd.uniform(0, 0.8), 0.1), rnd.uniform(0.15, 0.32), seed=60 + k, n=9)
    return bm_to_obj(bm, 'prop_cave', coll)


def make_collapsed_bridge(coll):
    """a broken wooden footbridge: leaning pilings, planks hanging into the water, slack ropes"""
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(14)
    for s in (-1, 1):
        for x in (-1.0, 1.0):
            lean = 0.18 * s if x > 0 else 0.08 * s
            limb(bm, col, (x, s * 3.0, -0.9), (x + lean * 0.5, s * 3.0 - lean, 0.75), 0.12, 0.1, WOOD_D, segs=6, seed=int(x + s * 3))
            disc(bm, col, (x + lean * 0.5, s * 3.0 - lean, 0.78), 0.11, 0.06, WOOD_L, segs=6)
        # deck stringers sloping down to the break
        for x in (-0.85, 0.85):
            box(bm, col, (x, s * 2.0, -0.05 - 0.15 * (x > 0)), (0.12, 2.1, 0.14), WOOD_D, rx=s * 0.3, seed=int(x * 10))
        for i in range(7):
            y = s * (3.0 - i * 0.32)
            z = 0.25 - i * 0.12
            if rnd.random() < 0.18:
                continue  # missing plank
            plank(bm, col, (rnd.uniform(-0.06, 0.06), y, z), 2.0, w=0.28, t=0.07, rgb=WOOD_GREY if rnd.random() < 0.4 else WOOD_M,
                  rz=math.pi / 2, rx=0, ry=s * 0.3 + rnd.uniform(-0.1, 0.1), seed=i * 3 + s)
        # planks dangling into the water at the break
        for k in range(2):
            plank(bm, col, (rnd.uniform(-0.6, 0.6), s * 0.9, -0.55), 1.1, w=0.26, rgb=WOOD_M, rz=rnd.uniform(-0.3, 0.3), rx=1.25 * s, seed=50 + k)
        # slack rope rail (sagging chain of short segments) on one side
        a, b = Vector((-1.0, s * 3.0, 0.7)), Vector((-0.9, s * 1.0, -0.4))
        prev = a
        for k in range(1, 6):
            t = k / 5
            p = a.lerp(b, t) + Vector((0, 0, -0.25 * math.sin(math.pi * t)))
            limb(bm, col, prev, p, 0.025, 0.025, ROPE, segs=4)
            prev = p
    plank(bm, col, (0.5, 0.2, -0.32), 1.8, w=0.3, rgb=WOOD_GREY, rz=1.0, seed=99)       # floating plank
    return bm_to_obj(bm, 'prop_collapsed_bridge', coll)


def make_log(coll):
    """fallen tree: tapered faceted trunk, broken branch stubs, root plate at one end, hollow dark end, moss + mushrooms"""
    bm = bmesh.new()
    col = color_layer(bm)
    bent_limb(bm, col, [Vector((0, -1.8, 0.4)), Vector((0.05, -0.6, 0.36)), Vector((-0.05, 0.6, 0.33)), Vector((0.02, 1.8, 0.28))], 0.4, 0.27, BARK_M, segs=8)
    disc(bm, col, (0.02, 1.81, 0.28), 0.23, 0.03, VOID, segs=8, axis='Y', lo=1.0)      # hollow end
    disc(bm, col, (0.02, 1.83, 0.28), 0.27, 0.02, srgb(0xC99A63), segs=8, axis='Y', lo=1.0, r_top=0.27)
    # root plate torn out of the ground at the base
    rnd = random.Random(3)
    for k in range(7):
        a = k * math.tau / 7
        bent_limb(bm, col, [Vector((0, -1.85, 0.4)), Vector((math.cos(a) * 0.45, -2.0, 0.4 + math.sin(a) * 0.45)),
                            Vector((math.cos(a) * 0.8, -2.05 + rnd.uniform(-0.1, 0.1), 0.35 + math.sin(a) * 0.75))], 0.11, 0.03, BARK_D, segs=4, seed=k)
    hull(bm, col, blob_pts((0, -2.0, 0.3), 0.5, (1, 0.35, 0.8), n=12, seed=4, flat=0.5), srgb(0x6B5136), lo=0.7)  # clod of earth
    for y, a in ((-0.4, 0.9), (0.7, -1.1), (1.2, 0.6)):
        limb(bm, col, (0, y, 0.55), (math.cos(a) * 0.55, y + 0.15, 0.95), 0.08, 0.04, BARK_M, segs=5)
    moss_cap(bm, col, (0.05, -0.3, 0.72), 0.55, (0.6, 1.4, 0.25), seed=1)
    moss_cap(bm, col, (0.0, 1.0, 0.6), 0.35, (0.6, 1.0, 0.25), seed=2)
    for k in range(3):  # little orange shelf fungi
        disc(bm, col, (0.36, 0.2 + k * 0.22, 0.35 + k * 0.06), 0.11 - k * 0.02, 0.04, srgb(0xE07A2E), segs=7, lo=0.85)
    return bm_to_obj(bm, 'prop_log', coll)


def make_rock_formation(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    stone(bm, col, (0, 0, 1.0), 1.0, (0.9, 0.85, 1.55), rgb=ST_M, seed=1, n=16, flat=0.7)
    stone(bm, col, (1.05, 0.4, 0.55), 0.72, (1.1, 1, 0.95), rgb=ST_D, seed=2, n=14)
    stone(bm, col, (-0.9, 0.55, 0.6), 0.66, (1, 0.9, 1.15), rgb=ST_L, seed=3, n=14)
    stone(bm, col, (0.45, -0.9, 0.28), 0.42, (1.2, 1, 0.7), rgb=ST_M, seed=4, n=10)
    stone(bm, col, (-0.5, -0.75, 0.18), 0.28, seed=5, n=9)
    moss_cap(bm, col, (0.0, 0.0, 2.35), 0.6, (1.1, 1.0, 0.3), seed=1)
    moss_cap(bm, col, (-0.9, 0.55, 1.25), 0.45, seed=2)
    return bm_to_obj(bm, 'prop_rock_formation', coll)


def ruin_block(bm, col, c, s, rgb, seed):
    """a weathered cut stone: box corners chipped by hulling jittered corner points"""
    rnd = random.Random(seed)
    pts = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                ch = 0.12 * min(s)
                p = Vector((sx * s[0] / 2, sy * s[1] / 2, sz * s[2] / 2))
                # each corner becomes 2 chipped points
                pts.append(p - Vector((sx * ch * rnd.uniform(0.3, 1), 0, 0)))
                pts.append(p - Vector((0, sy * ch * rnd.uniform(0.3, 1), sz * ch * rnd.uniform(0, 0.8))))
    hull(bm, col, [Vector(c) + p for p in pts], rgb, lo=0.62, hi=1.06, seed=seed)


def make_ruin_wall(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(31)
    heights = [4, 3, 3, 2, 2, 1, 1]
    for i, h in enumerate(heights):
        for j in range(h):
            off = 0.3 if j % 2 else 0.0
            x = -1.8 + i * 0.6 + off * 0.5 + rnd.uniform(-0.03, 0.03)
            ruin_block(bm, col, (x, rnd.uniform(-0.04, 0.04), 0.27 + j * 0.54), (0.58, 0.7, 0.52), [t * rnd.uniform(0.9, 1.05) for t in (ST_L if (i + j) % 2 else ST_M)], seed=i * 7 + j)
    for k in range(4):  # tumbled blocks
        ruin_block(bm, col, (0.9 + rnd.uniform(0, 1.4), rnd.uniform(-1.0, 1.0), 0.22), (0.55, 0.6, 0.45), ST_M, seed=90 + k)
    moss_cap(bm, col, (-1.8, 0, 2.2), 0.42, seed=1)
    moss_cap(bm, col, (-0.9, 0, 1.65), 0.38, seed=2)
    # ivy strands down the face
    for k in range(4):
        x = -1.9 + k * 0.35
        bent_limb(bm, col, [Vector((x, -0.37, 2.0 - k * 0.3)), Vector((x + 0.1, -0.4, 1.2 - k * 0.2)), Vector((x - 0.05, -0.38, 0.3))], 0.03, 0.02, MOSS_D, segs=4)
    return bm_to_obj(bm, 'prop_ruin_wall', coll)


def make_ruin(coll):
    """landmark: a ruined stone archway on a cracked dais, one side collapsed, overgrown"""
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(42)
    for i in range(14):  # cracked paving slabs
        x, y = -2.4 + (i % 7) * 0.8, -0.75 + (i // 7) * 1.5
        ruin_block(bm, col, (x + rnd.uniform(-0.05, 0.05), y, 0.06 - rnd.uniform(0, 0.05)), (0.76, 1.45, 0.14), ST_M if i % 3 else ST_D, seed=i)
    # left pillar intact (stacked drums), right pillar broken halfway
    for side, n in ((-1, 5), (1, 3)):
        for j in range(n):
            ruin_block(bm, col, (side * 1.6 + rnd.uniform(-0.04, 0.04), rnd.uniform(-0.04, 0.04), 0.4 + j * 0.62), (0.8, 0.8, 0.6), ST_L if j % 2 else ST_M, seed=20 + j + side * 5)
    # arch voussoirs from the left pillar, broken off midway
    for k in range(4):  # arch voussoirs springing from the left capital, snapped off before the keystone
        a = math.pi - (k + 0.5) * math.pi / 9
        c = (math.cos(a) * 1.6, 0, 3.3 + math.sin(a) * 1.2)
        box(bm, col, c, (0.48, 0.78, 0.42), ST_L if k % 2 else ST_M, ry=(a - math.pi / 2), seed=40 + k)
    box(bm, col, (-1.6, 0, 3.2), (1.0, 0.95, 0.25), ST_D)                               # capital
    # fallen voussoirs and a toppled drum
    for k in range(3):
        box(bm, col, (1.2 + k * 0.5, 0.9 + rnd.uniform(-0.2, 0.2), 0.3), (0.7, 0.75, 0.48), ST_M, rz=rnd.uniform(0, 1), ry=rnd.uniform(-0.3, 0.3), seed=60 + k)
    disc(bm, col, (2.4, -0.8, 0.32), 0.38, 0.9, ST_L, segs=10, axis='X', rot=0.4)
    # carved rune glowing faintly on the intact pillar
    box(bm, col, (-1.6, -0.42, 1.65), (0.22, 0.03, 0.32), srgb(0x7FF3E0), lo=1.0)
    for i, c in enumerate(((-1.6, 0, 4.25), (-0.9, 0, 4.4), (1.6, 0, 2.15), (0.0, -0.6, 0.2))):
        moss_cap(bm, col, c, 0.42, seed=i)
    for k in range(5):  # ivy
        x = -1.85 + k * 0.12
        bent_limb(bm, col, [Vector((x, -0.42, 3.4)), Vector((x + 0.08, -0.45, 2.2)), Vector((x - 0.04, -0.43, 0.6))], 0.03, 0.02, MOSS_D, segs=4)
    return bm_to_obj(bm, 'landmark_ruin', coll)


def make_pillar(coll, broken=False):
    bm = bmesh.new()
    col = color_layer(bm)
    ruin_block(bm, col, (0, 0, 0.2), (0.95, 0.95, 0.4), ST_D, seed=1)
    n = 2 if broken else 5
    for j in range(n):
        disc(bm, col, (0, 0, 0.4 + j * 0.66 + 0.33), 0.33 - 0.01 * j, 0.62, ST_L if j % 2 else ST_M, segs=10, rot=j * 0.3, lo=0.68)
    if broken:  # jagged break + toppled drums
        hull(bm, col, [Vector((math.cos(a) * 0.32, math.sin(a) * 0.32, 1.72)) for a in (0, 1.2, 2.5, 3.7, 5.0)] +
             [Vector((0.1, 0.0, 2.1)), Vector((-0.15, 0.1, 1.95))], ST_M, lo=0.7)
        disc(bm, col, (0.95, 0.55, 0.32), 0.32, 0.64, ST_L, segs=10, axis='X', rot=0.7)
        disc(bm, col, (1.6, -0.2, 0.3), 0.3, 0.6, ST_M, segs=10, axis='X', rot=1.5)
    else:
        ruin_block(bm, col, (0, 0, 3.95), (1.0, 1.0, 0.32), ST_D, seed=2)
        moss_cap(bm, col, (0, 0, 4.15), 0.45, seed=3)
    moss_cap(bm, col, (0, 0, 0.42), 0.55, (1.2, 1.2, 0.2), seed=4)
    return bm_to_obj(bm, 'prop_pillar_broken' if broken else 'prop_pillar', coll)


def make_campfire(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    for i in range(9):
        a = i * math.tau / 9
        stone(bm, col, (math.cos(a) * 0.55, math.sin(a) * 0.55, 0.09), 0.17, (1.2, 1, 0.75), rgb=ST_D if i % 2 else ST_M, seed=i, n=10)
    disc(bm, col, (0, 0, 0.02), 0.45, 0.03, srgb(0x2A2220), segs=10, lo=1.0)           # ash bed
    for a in (0.3, 1.5, 2.6, 3.8, 5.0):  # charred logs tipi
        limb(bm, col, (math.cos(a) * 0.42, math.sin(a) * 0.42, 0.04), (0.0, 0.0, 0.42), 0.06, 0.035, srgb(0x2E2420), segs=5)
    # embers: low glowing gems (the fire died long ago; only coals still smoulder)
    for k, (x, y) in enumerate(((0.08, 0.05), (-0.1, 0.02), (0.0, -0.1), (0.12, -0.08))):
        hull(bm, col, blob_pts((x, y, 0.07), 0.08, (1, 1, 0.6), n=8, seed=k), FIRE1 if k % 2 else FIRE2, lo=1.0, hi=1.1)
    # a small stylized flame: two twisted faceted spikes
    for k, (h, r, rgb) in enumerate(((0.55, 0.16, FIRE1), (0.38, 0.1, FIRE2))):
        pts = [Vector((math.cos(a) * r, math.sin(a) * r, 0.1)) for a in (0, 2.1, 4.2)] + [Vector((0.03 * k, 0.02, 0.1 + h)), Vector((0, 0, 0.1 + h * 0.4))]
        hull(bm, col, pts, rgb, lo=1.0, hi=1.05)
    # cooking spit on Y-sticks with an abandoned pot
    for s in (-1, 1):
        limb(bm, col, (s * 0.7, 0, 0), (s * 0.7, 0, 0.75), 0.03, 0.025, WOOD_D, segs=4)
    limb(bm, col, (-0.75, 0, 0.72), (0.75, 0, 0.72), 0.02, 0.02, WOOD_D, segs=4)
    disc(bm, col, (0.0, 0, 0.5), 0.17, 0.2, IRON_D, segs=8, r_top=0.14)
    return bm_to_obj(bm, 'prop_campfire', coll)


def make_tent(coll):
    """abandoned A-frame tent: sagging canvas with a tear, guy ropes, a torn red flap"""
    bm = bmesh.new()
    col = color_layer(bm)
    for s in (-1, 1):
        tmp = bmesh.new()
        bmesh.ops.create_grid(tmp, x_segments=4, y_segments=6, size=0.5)
        for v in tmp.verts:  # x in [-.5,.5] -> slope from ridge to ground; y -> length
            u = v.co.x + 0.5
            yy = v.co.y * 2.8
            sag = 0.12 * math.sin(math.pi * u) * (0.6 + 0.4 * math.cos(yy))
            v.co = Vector((s * (0.08 + u * 1.25), yy, 1.45 - u * 1.42 - sag))
        if s > 0:  # tear: drop two faces
            dead = [f for f in tmp.faces if 0.35 < f.calc_center_median().z < 0.95 and 0.2 < f.calc_center_median().y < 0.9][:2]
            bmesh.ops.delete(tmp, geom=dead, context='FACES')
        bmesh.ops.solidify(tmp, geom=tmp.faces[:], thickness=0.04)
        _paint(tmp, lambda f: [c * (0.72 + 0.3 * max(0.0, f.normal.z)) for c in CLOTH_L])
        merge(bm, tmp, col)
    limb(bm, col, (0, -1.5, 1.5), (0, 1.5, 1.5), 0.04, 0.04, WOOD_D, segs=5)
    for y in (-1.4, 1.4):
        limb(bm, col, (0, y, 0), (0, y, 1.52), 0.04, 0.04, WOOD_D, segs=5)
        for s in (-1, 1):  # guy ropes + pegs
            limb(bm, col, (0, y, 1.5), (s * 1.9, y * 1.25, 0.05), 0.012, 0.012, ROPE, segs=3)
            limb(bm, col, (s * 1.9, y * 1.25, -0.05), (s * 1.9, y * 1.25, 0.2), 0.03, 0.02, WOOD_D, segs=4)
    box(bm, col, (0.45, -1.48, 0.55), (0.75, 0.04, 0.9), CLOTH_R, ry=0.35, rz=0.4)   # torn red flap
    disc(bm, col, (-0.3, -1.9, 0.04), 0.35, 0.05, srgb(0x6A4E8A), segs=8, lo=0.8)       # discarded bedroll
    disc(bm, col, (-0.3, -1.9, 0.14), 0.12, 0.6, srgb(0x6A4E8A), segs=8, axis='X', lo=0.8)
    return bm_to_obj(bm, 'prop_tent', coll)


def make_crate(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    for i in range(4):
        box(bm, col, (0, 0, 0.1 + i * 0.2), (0.8, 0.8, 0.18), WOOD_L if i % 2 else WOOD_M, seed=i)
    for x in (-0.38, 0.38):
        for y in (-0.38, 0.38):
            box(bm, col, (x, y, 0.4), (0.09, 0.09, 0.82), WOOD_D)
    for s in (-1, 1):
        box(bm, col, (0, s * 0.42, 0.4), (0.95, 0.04, 0.09), WOOD_D, ry=0.85 * s)        # diagonal braces
    box(bm, col, (0.08, 0.05, 0.84), (0.75, 0.25, 0.06), WOOD_GREY, rz=0.5)              # loose lid plank
    return bm_to_obj(bm, 'prop_crate', coll)


def make_barrel(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    disc(bm, col, (0, 0, 0.225), 0.36, 0.45, WOOD_M, segs=12, r_top=0.43)
    disc(bm, col, (0, 0, 0.675), 0.43, 0.45, WOOD_M, segs=12, r_top=0.36)
    for z, r in ((0.1, 0.38), (0.32, 0.43), (0.58, 0.43), (0.8, 0.38)):
        disc(bm, col, (0, 0, z), r + 0.015, 0.06, RUST, segs=12)
    disc(bm, col, (0, 0, 0.9), 0.34, 0.02, WOOD_D, segs=12)
    return bm_to_obj(bm, 'prop_barrel', coll)


def make_stump(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    disc(bm, col, (0, 0, 0.27), 0.46, 0.55, BARK_M, segs=8, r_top=0.38)
    hull(bm, col, [Vector((math.cos(a) * 0.37, math.sin(a) * 0.37, 0.55)) for a in [k * math.tau / 8 for k in range(8)]] +
         [Vector((0.1, 0.05, 0.78)), Vector((-0.1, 0.1, 0.62))], srgb(0xC99A63), lo=0.8)   # jagged splintered top
    for i in range(5):
        a = i * math.tau / 5 + 0.3
        bent_limb(bm, col, [Vector((0, 0, 0.3)), Vector((math.cos(a) * 0.4, math.sin(a) * 0.4, 0.12)), Vector((math.cos(a) * 0.72, math.sin(a) * 0.72, -0.05))], 0.13, 0.04, BARK_D, segs=5)
    for k, (x, y, s) in enumerate(((0.3, 0.2, 1), (0.42, -0.05, 0.7), (-0.35, 0.3, 0.8))):
        limb(bm, col, (x, y, 0.05), (x, y, 0.18 * s), 0.025, 0.02, BONE_L, segs=5)
        disc(bm, col, (x, y, 0.2 * s), 0.08 * s, 0.05, srgb(0xD8423A), segs=7, r_top=0.03)
    return bm_to_obj(bm, 'prop_stump', coll)


def make_broken_house(coll):
    """collapsed shack: two standing wall corners, a roof slab slid to the ground, scattered planks"""
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(71)
    for i in range(10):  # footing stones
        a = i * math.tau / 10
        stone(bm, col, (math.cos(a) * 1.9, math.sin(a) * 1.5, 0.15), 0.28, seed=i, n=10)
    box(bm, col, (0, 0, 0.22), (3.6, 3.0, 0.12), WOOD_D)
    for i in range(8):  # back wall: jagged heights
        h = [2.4, 2.3, 2.1, 1.7, 1.2, 1.4, 0.8, 0.5][i]
        box(bm, col, (-1.75 + i * 0.47, 1.45, 0.28 + h / 2), (0.43, 0.1, h), [t * rnd.uniform(0.85, 1.05) for t in (WOOD_M if i % 2 else WOOD_GREY)], seed=i)
    for i in range(6):  # left wall
        h = [2.4, 2.2, 1.9, 1.3, 0.9, 0.5][i]
        box(bm, col, (-1.85, 1.2 - i * 0.48, 0.28 + h / 2), (0.1, 0.44, h), [t * rnd.uniform(0.85, 1.05) for t in (WOOD_L if i % 2 else WOOD_M)], seed=10 + i)
    box(bm, col, (-1.85, 1.45, 1.55), (0.22, 0.22, 2.7), WOOD_D)
    box(bm, col, (1.9, 1.45, 0.9), (0.22, 0.22, 1.4), WOOD_D, ry=0.25)                # snapped post
    # roof slab slid down, resting on the ground at an angle
    for r in range(5):
        for k in range(6):
            box(bm, col, (0.5 + k * 0.5 - 1.2, -0.3 - r * 0.42, 0.95 - r * 0.17), (0.52, 0.48, 0.07),
                [c * rnd.uniform(0.85, 1.1) for c in (SHINGLE if (r + k) % 3 else SHINGLE2)], rx=0.4, rz=0.15, seed=r * 10 + k)
    for k in range(7):
        plank(bm, col, (rnd.uniform(-1.4, 1.8), rnd.uniform(-2.2, 1.0), 0.32 + k * 0.02), rnd.uniform(1.0, 1.8), rgb=WOOD_GREY if k % 2 else WOOD_M, rz=rnd.uniform(0, 3), seed=30 + k)
    disc(bm, col, (-1.3, 0.9, 0.55), 0.3, 0.6, WOOD_M, segs=10, axis='X', rot=0.5)     # tipped barrel
    return bm_to_obj(bm, 'prop_broken_house', coll)


def make_cart(coll):
    """abandoned hand cart, tipped onto a broken wheel, cargo spilled"""
    bm = bmesh.new()
    col = color_layer(bm)
    tilt = 0.22
    for i in range(5):  # bed planks
        box(bm, col, (-0.56 + i * 0.28, 0, 0.7 - (-0.56 + i * 0.28) * tilt), (0.26, 2.0, 0.08), WOOD_M if i % 2 else WOOD_L, ry=tilt, seed=i)
    for s in (-1, 1):
        for j in range(2):  # side boards
            box(bm, col, (s * 0.72, 0, 0.85 + j * 0.2 - s * 0.72 * tilt), (0.07, 2.0, 0.17), WOOD_GREY if j else WOOD_M, ry=tilt, seed=10 + j)
        box(bm, col, (s * 0.4, -1.75, 0.45), (0.09, 1.7, 0.09), WOOD_D, rx=0.35)        # handles to the ground
    box(bm, col, (0, 1.0, 0.95 - 0.0), (1.5, 0.07, 0.4), WOOD_M, ry=tilt)
    # good wheel (spoked) on +x, broken wheel lying flat on -x
    def wheel_at(c, axis, broken=False):
        disc(bm, col, c, 0.5, 0.1, WOOD_D, segs=12, axis=axis)
        disc(bm, col, c, 0.4, 0.12, WOOD_L, segs=12, axis=axis, lo=0.85)
        disc(bm, col, c, 0.1, 0.18, IRON_D, segs=8, axis=axis)
    wheel_at((0.85, 0, 0.5), 'X')
    for k in range(6):
        a = k * math.pi / 3
        limb(bm, col, (0.92, 0, 0.5), (0.92, math.cos(a) * 0.42, 0.5 + math.sin(a) * 0.42), 0.03, 0.03, WOOD_D, segs=4)
    wheel_at((-1.3, 0.5, 0.06), 'Z')
    box(bm, col, (-1.0, -0.2, 0.05), (0.08, 0.6, 0.06), WOOD_D, rz=0.7)               # snapped spoke
    # spilled sacks + apples
    for k, (x, y) in enumerate(((0.2, 1.5), (-0.4, 1.7))):
        hull(bm, col, blob_pts((x, y, 0.2), 0.28, (1, 0.8, 0.75), n=12, seed=k, flat=0.6), CLOTH_L, lo=0.7, seed=k)
    for k in range(4):
        hull(bm, col, blob_pts((0.6 + k * 0.15, 1.8 - k * 0.1, 0.06), 0.06, n=8, seed=20 + k), srgb(0xC8382E), lo=0.8)
    return bm_to_obj(bm, 'prop_cart', coll)


def make_statue(coll):
    """ancient guardian statue: hooded figure holding a sword, cracked plinth, moss and a lost arm"""
    bm = bmesh.new()
    col = color_layer(bm)
    ruin_block(bm, col, (0, 0, 0.3), (1.5, 1.5, 0.6), ST_D, seed=1)
    ruin_block(bm, col, (0, 0, 0.78), (1.15, 1.15, 0.36), ST_M, seed=2)
    # robe: faceted tapering hull, wider at the hem
    pts = [Vector((math.cos(a) * 0.55, math.sin(a) * 0.5, 0.96)) for a in [k * math.tau / 8 for k in range(8)]] + \
          [Vector((math.cos(a) * 0.36, math.sin(a) * 0.3, 2.3)) for a in [k * math.tau / 6 for k in range(6)]] + \
          [Vector((math.cos(a) * 0.42, math.sin(a) * 0.36, 2.55)) for a in [k * math.tau / 6 + 0.5 for k in range(6)]]
    hull(bm, col, pts, ST_L, lo=0.6, hi=1.05)
    # hood + shadowed face
    hull(bm, col, blob_pts((0, 0.02, 2.85), 0.32, (1, 1, 1.2), n=12, seed=3, flat=0.3) + [Vector((0, 0.1, 3.3))], ST_L, lo=0.65)
    hull(bm, col, blob_pts((0, -0.2, 2.8), 0.16, (1, 0.5, 1.1), n=8, seed=4), VOID, lo=1, hi=1)
    # sword held point-down in front, hands on the pommel
    box(bm, col, (0, -0.42, 1.65), (0.1, 0.05, 1.3), ST_M)
    box(bm, col, (0, -0.42, 2.35), (0.42, 0.08, 0.08), ST_D)
    hull(bm, col, blob_pts((0, -0.42, 2.45), 0.14, (1.3, 0.8, 0.7), n=8, seed=5), ST_L, lo=0.7)
    # broken-off arm at its feet
    limb(bm, col, (0.7, -0.75, 0.12), (1.15, -0.4, 0.12), 0.1, 0.09, ST_L, segs=6)
    for i, c in enumerate(((0.3, -0.3, 1.25), (-0.25, 0.1, 2.5), (0, 0, 3.25), (-0.6, -0.6, 0.65))):
        moss_cap(bm, col, c, 0.28, seed=i)
    return bm_to_obj(bm, 'prop_statue', coll)


def make_fence(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(5)
    xs = (-1.8, -0.6, 0.6, 1.8)
    for i, x in enumerate(xs):
        h = (1.05, 0.95, 0.5, 1.0)[i]
        limb(bm, col, (x, 0, -0.05), (x + rnd.uniform(-0.06, 0.06), rnd.uniform(-0.05, 0.05), h), 0.08, 0.065, WOOD_D, segs=6, seed=i)
        disc(bm, col, (x, 0, h + 0.02), 0.07, 0.05, WOOD_L, segs=6, r_top=0.03)
    for z in (0.75, 0.4):
        for i in range(2):
            plank(bm, col, ((xs[i] + xs[i + 1]) / 2, 0, z + rnd.uniform(-0.03, 0.03)), 1.3, w=0.13, t=0.06, rgb=WOOD_GREY if (i + int(z * 10)) % 2 else WOOD_M, rz=math.pi / 2, ry=rnd.uniform(-0.06, 0.06), seed=i + int(z * 10))
    plank(bm, col, (1.15, 0.0, 0.42), 1.3, w=0.13, t=0.06, rgb=WOOD_M, rz=math.pi / 2, ry=0.55, seed=40)       # one rail dropped at one end
    plank(bm, col, (1.3, 0.35, 0.05), 1.2, w=0.13, t=0.06, rgb=WOOD_GREY, rz=1.1, seed=41)                     # fallen rail
    return bm_to_obj(bm, 'prop_fence', coll)


def make_well(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    for ring in range(3):  # coursed stone ring, offset per course
        for i in range(11):
            a = (i + 0.5 * (ring % 2)) * math.tau / 11
            ruin_block(bm, col, (math.cos(a) * 0.88, math.sin(a) * 0.88, 0.15 + ring * 0.28), (0.5, 0.3, 0.27), ST_L if (i + ring) % 2 else ST_M, seed=ring * 20 + i)
    disc(bm, col, (0, 0, 0.6), 0.72, 0.02, srgb(0x0E2228), segs=12, lo=1.0)
    for s in (-1, 1):
        limb(bm, col, (s * 0.92, 0, 0.3), (s * 0.92, 0, 2.05), 0.08, 0.07, WOOD_D, segs=6)
    limb(bm, col, (-1.05, 0, 1.75), (1.05, 0, 1.75), 0.06, 0.06, WOOD_M, segs=6)       # windlass
    disc(bm, col, (0.35, 0, 1.75), 0.11, 0.5, ROPE, segs=8, axis='X')
    limb(bm, col, (0.1, 0, 1.7), (0.1, 0, 1.15), 0.012, 0.012, ROPE, segs=3)
    disc(bm, col, (0.1, 0, 1.05), 0.14, 0.22, WOOD_M, segs=8, r_top=0.17)              # bucket
    # little gable roof, half its shingles gone
    rnd = random.Random(2)
    for s in (-1, 1):
        for r in range(3):
            for k in range(4):
                if s > 0 and r == 1 and k in (1, 2):
                    continue
                box(bm, col, (-0.75 + k * 0.5, s * (0.2 + r * 0.32), 2.35 - r * 0.2), (0.52, 0.36, 0.06), [c * rnd.uniform(0.85, 1.1) for c in (SHINGLE if (r + k) % 2 else SHINGLE2)], rx=-s * 0.55, seed=r * 4 + k)
    moss_cap(bm, col, (0.7, -0.7, 0.75), 0.3, seed=2)
    return bm_to_obj(bm, 'prop_well', coll)


# ------------------------------------------------------------------ LANDMARKS (hut, temple, walkable bridge)
def make_hut(coll):
    """woodcutter's hut (still lived-in feel, gone quiet): log-cabin walls, deep shingle roof, porch, chimney,
    lit windows, woodpile + chopping block. Footprint ~3.4 m, fits the 3.2 m collision radius."""
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(81)
    W, D = 3.2, 3.0
    for i in range(18):  # stone footing
        a = i * math.tau / 18
        stone(bm, col, (math.cos(a) * W * 0.56, math.sin(a) * D * 0.56, 0.18), 0.3, (1.1, 1, 0.7), seed=i, n=10)
    box(bm, col, (0, 0, 0.3), (W, D, 0.16), WOOD_D)
    # log walls: horizontal logs, alternating sides overlap at the corners
    for j in range(7):
        z = 0.5 + j * 0.3
        for s in (-1, 1):
            off = 0.12 if j % 2 else 0
            limb(bm, col, (-W / 2 - 0.25 - off, s * D / 2, z), (W / 2 + 0.25 + off, s * D / 2, z), 0.15, 0.15, [c * rnd.uniform(0.9, 1.06) for c in (WOOD_M if (j + s) % 2 else WOOD_L)], segs=7, seed=j)
            limb(bm, col, (s * W / 2, -D / 2 - 0.25 - (0.12 - off), z + 0.15), (s * W / 2, D / 2 + 0.25 + (0.12 - off), z + 0.15), 0.15, 0.15, [c * rnd.uniform(0.9, 1.06) for c in (WOOD_L if (j + s) % 2 else WOOD_M)], segs=7, seed=j + 9)
    # log ends (pale rings) at the corners
    for sx in (-1, 1):
        for sy in (-1, 1):
            for j in range(0, 7, 2):
                disc(bm, col, (sx * (W / 2 + 0.27), sy * D / 2, 0.5 + j * 0.3), 0.13, 0.03, srgb(0xD9B27A), segs=7, axis='X', lo=1.0)
    # door + lit windows on the front (-y) and sides
    box(bm, col, (0.5, -D / 2 - 0.12, 1.15), (0.8, 0.08, 1.55), WOOD_D)
    for k in range(4):
        box(bm, col, (0.2 + k * 0.2, -D / 2 - 0.17, 1.15), (0.17, 0.03, 1.5), WOOD_M if k % 2 else WOOD_L, seed=k)
    disc(bm, col, (0.8, -D / 2 - 0.2, 1.15), 0.04, 0.05, IRON_D, segs=6, axis='Y')
    for c, ax in (((-0.8, -D / 2 - 0.12, 1.5), 'y'), ((-W / 2 - 0.12, 0.3, 1.5), 'x'), ((W / 2 + 0.12, -0.3, 1.5), 'x')):
        sz = (0.62, 0.05, 0.55) if ax == 'y' else (0.05, 0.62, 0.55)
        box(bm, col, c, sz, GLOW, lo=1.0)
        fr = (0.75, 0.09, 0.08) if ax == 'y' else (0.09, 0.75, 0.08)
        for dz in (-0.3, 0.3, 0.0):
            box(bm, col, (c[0], c[1], c[2] + dz), fr, WOOD_D)
        box(bm, col, c, (0.08, 0.09, 0.62) if ax == 'y' else (0.09, 0.08, 0.62), WOOD_D)
        box(bm, col, (c[0], c[1] - (0.12 if ax == 'y' else 0), c[2] - 0.38), (0.8, 0.22, 0.12) if ax == 'y' else (0.22, 0.8, 0.12), WOOD_D)  # sill
    for k, x in enumerate((-1.0, -0.75, -0.55)):  # flower box under the front window
        hull(bm, col, blob_pts((x, -D / 2 - 0.3, 1.18), 0.1, n=8, seed=k), (srgb(0xFF6B8A), srgb(0xFFD34D), srgb(0xFFFFFF))[k], lo=0.85)
    # deep roof: two slopes of overlapping shingle rows, eaves overhanging, a porch roof over the door
    pitch, ridge = 0.68, 4.35
    run = D / 2 + 0.75
    for s in (-1, 1):
        rows = 8
        for r in range(rows):
            t = (r + 0.5) / rows
            y, z = s * t * run, ridge - t * run * math.tan(pitch)
            for k in range(8):
                x = -W / 2 - 0.55 + (k + 0.5) * (W + 1.1) / 8 + (0.1 if r % 2 else 0)
                # rows alternate subtly (reads as courses, not a checkerboard); moss creeps along the lower eaves
                tone = lerp(SHINGLE, SHINGLE2, 0.35 if r % 2 else 0.0)
                if r >= rows - 2 and rnd.random() < 0.3:
                    tone = lerp(tone, MOSS_D, 0.55)
                box(bm, col, (x, y, z), ((W + 1.1) / 8 + 0.05, run / rows + 0.12, 0.08), [c * rnd.uniform(0.95, 1.04) for c in tone], rx=-s * pitch, seed=r * 10 + k)
    box(bm, col, (0, 0, ridge + 0.06), (W + 1.25, 0.24, 0.2), WOOD_D)
    for x in (-W / 2 - 0.1, W / 2 + 0.1):  # gable triangles
        for j in range(6):
            wj = D * (1 - (j + 0.5) / 6.3)
            box(bm, col, (x, 0, 2.65 + j * 0.27), (0.12, wj, 0.26), WOOD_L if j % 2 else WOOD_M, seed=60 + j)
    # porch: two posts + small lean-to roof
    for x in (-0.05, 1.05):
        limb(bm, col, (x, -D / 2 - 1.0, 0.25), (x, -D / 2 - 1.0, 2.0), 0.07, 0.06, WOOD_D, segs=6)
    box(bm, col, (0.5, -D / 2 - 0.55, 2.1), (1.5, 1.2, 0.07), SHINGLE2, rx=0.35)
    stone(bm, col, (0.5, -D / 2 - 0.75, 0.15), 0.5, (1.4, 0.9, 0.4), rgb=ST_L, seed=5)
    # chimney of stacked stones with smoke-blackened cap
    for j in range(9):
        stone(bm, col, (W / 2 - 0.55 + (0.04 if j % 2 else -0.04), D * 0.22, 0.5 + j * 0.48), 0.32, (1.2, 1.15, 0.65), seed=120 + j, n=10, flat=0.5)
    disc(bm, col, (W / 2 - 0.55, D * 0.22, 4.85), 0.24, 0.12, srgb(0x2A2422), segs=6)
    # woodpile under a lean-to on the +x side, chopping block with an axe
    for row in range(3):
        for k in range(5 - row):
            disc(bm, col, (W / 2 + 0.75, -0.9 + k * 0.36 + row * 0.18, 0.35 + row * 0.3), 0.15, 1.1, WOOD_M if (k + row) % 2 else BARK_M, segs=7, axis='X', lo=0.8)
            disc(bm, col, (W / 2 + 1.31, -0.9 + k * 0.36 + row * 0.18, 0.35 + row * 0.3), 0.13, 0.02, srgb(0xD9B27A), segs=7, axis='X', lo=1.0)
    disc(bm, col, (W / 2 + 0.9, -D / 2 - 0.9, 0.25), 0.3, 0.5, BARK_M, segs=8)
    disc(bm, col, (W / 2 + 0.9, -D / 2 - 0.9, 0.51), 0.28, 0.02, srgb(0xD9B27A), segs=8, lo=1.0)
    limb(bm, col, (W / 2 + 0.95, -D / 2 - 0.9, 0.5), (W / 2 + 1.15, -D / 2 - 1.3, 1.05), 0.03, 0.03, WOOD_L, segs=4)
    box(bm, col, (W / 2 + 0.95, -D / 2 - 0.88, 0.58), (0.06, 0.26, 0.18), IRON_D, rz=0.4)
    return bm_to_obj(bm, 'landmark_hut', coll)


def make_temple(coll):
    """the golden temple: ancient stepped stone dais, ring of fluted columns (two broken), a faceted golden dome
    with a crack, glowing doorway, vines and fallen drums. Radius ~3.4 m."""
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(91)
    # three stepped tiers of cut stone blocks arranged in rings
    for tier, (r, h) in enumerate(((3.25, 0.32), (2.85, 0.32), (2.5, 0.3))):
        n = 18 - tier * 2
        for i in range(n):
            a = i * math.tau / n + tier * 0.1
            ln = 2 * r * math.sin(math.pi / n) + 0.05
            box(bm, col, (math.cos(a) * (r - 0.3), math.sin(a) * (r - 0.3), tier * 0.32 + h / 2), (0.62, ln, h), [c * rnd.uniform(0.9, 1.04) for c in (ST_M if (i + tier) % 2 else ST_L)], rz=a, seed=tier * 30 + i)
        disc(bm, col, (0, 0, tier * 0.32 + h / 2), r - 0.55, h, ST_D, segs=n)
    # grand front stair (-y)
    for k in range(4):
        box(bm, col, (0, -3.25 - 0.3 * k + 0.6, 0.12 + 0.24 * (3 - k) / 2), (1.8, 0.32, 0.24 + 0.24 * (3 - k)), ST_L if k % 2 else ST_M, seed=80 + k)
    for s in (-1, 1):  # stair cheek blocks with gold finials
        ruin_block(bm, col, (s * 1.05, -3.0, 0.45), (0.4, 1.0, 0.9), ST_D, seed=85 + s)
        hull(bm, col, blob_pts((s * 1.05, -3.2, 1.05), 0.17, (1, 1, 1.4), n=8, seed=86 + s), GOLD_L, lo=0.8, hi=1.15)
    base = 0.92
    # inner sanctum: octagonal wall with a glowing arched doorway facing -y
    disc(bm, col, (0, 0, base + 1.1), 1.55, 2.2, srgb(0x9C7A55), segs=8, rot=math.pi / 8, lo=0.7)
    for k in range(6):
        a = math.pi * k / 5
        pts = [Vector((math.cos(a) * 0.48, -1.5, base + 0.95 + math.sin(a) * 0.48)) for a in [math.pi * q / 6 for q in range(7)]]
    door = [Vector((x, -1.48, base)) for x in (-0.48, 0.48)] + [Vector((math.cos(a) * 0.48, -1.48, base + 1.0 + math.sin(a) * 0.5)) for a in [math.pi * q / 6 for q in range(7)]]
    hull(bm, col, door + [Vector((p.x, -1.6, p.z)) for p in door], srgb(0x7FF3E0), lo=1.0, hi=1.0, var=0)
    # column ring: 8 fluted columns (hex drums + capitals), two snapped
    for i in range(8):
        a = i * math.tau / 8 + math.pi / 8
        cx, cy = math.cos(a) * 2.15, math.sin(a) * 2.15
        broken = i in (2, 5)
        nd = 2 if broken else 4
        ruin_block(bm, col, (cx, cy, base + 0.12), (0.62, 0.62, 0.24), ST_D, seed=100 + i)
        for j in range(nd):
            disc(bm, col, (cx, cy, base + 0.24 + j * 0.56 + 0.28), 0.24, 0.54, srgb(0xE8DDBF) if j % 2 else srgb(0xD8CCAA), segs=8, rot=j * 0.2, lo=0.7)
        if broken:
            hull(bm, col, [Vector((cx + math.cos(q) * 0.24, cy + math.sin(q) * 0.24, base + 1.36)) for q in (0, 1.3, 2.6, 3.9, 5.2)] + [Vector((cx + 0.08, cy, base + 1.7))], srgb(0xD8CCAA), lo=0.7)
            d = Vector((math.cos(a), math.sin(a), 0))
            disc(bm, col, (cx + d.x * 1.3, cy + d.y * 1.3, 0.25), 0.24, 0.54, srgb(0xE8DDBF), segs=8, axis='X', rot=a + 1.2)
        else:
            ruin_block(bm, col, (cx, cy, base + 2.6), (0.62, 0.62, 0.22), srgb(0xE8DDBF), seed=110 + i)
    # entablature ring resting on the intact columns
    for i in range(16):
        a = i * math.tau / 16
        if 2.2 < (a % math.tau) < 2.7:   # gap above a broken column
            continue
        box(bm, col, (math.cos(a) * 2.15, math.sin(a) * 2.15, base + 2.85), (0.55, 0.9, 0.3), srgb(0xE8DDBF), rz=a, seed=130 + i)
    # faceted golden dome (low-segment hemisphere, flat shaded facets glint) + lantern finial
    tmp_pts = []
    for ring in range(5):
        el = ring * (math.pi / 2) / 5
        n = 12
        for q in range(n):
            az = q * math.tau / n + ring * 0.26
            tmp_pts.append(Vector((math.cos(az) * math.cos(el) * 1.95, math.sin(az) * math.cos(el) * 1.95, base + 2.2 + math.sin(el) * 1.5)))
    tmp_pts.append(Vector((0, 0, base + 3.75)))
    hull(bm, col, tmp_pts, srgb(0xE9A92A), lo=0.55, hi=1.05, var=0.07, seed=4)
    for q in range(6):  # crack: a dark seam down one face
        box(bm, col, (0.95 + q * 0.06, -1.05 - q * 0.05, base + 3.3 - q * 0.17), (0.07, 0.05, 0.22), srgb(0x5A3A12), rz=0.8, rx=0.6)
    disc(bm, col, (0, 0, base + 3.85), 0.32, 0.25, GOLD_D, segs=8)
    for k in range(4):
        a = k * math.pi / 2
        limb(bm, col, (math.cos(a) * 0.22, math.sin(a) * 0.22, base + 3.95), (math.cos(a) * 0.22, math.sin(a) * 0.22, base + 4.35), 0.04, 0.04, GOLD_D, segs=4)
    disc(bm, col, (0, 0, base + 4.15), 0.17, 0.35, GLOW, segs=6, lo=1.0)
    disc(bm, col, (0, 0, base + 4.45), 0.3, 0.3, GOLD_L, segs=8, r_top=0.02)
    # vines over the dome edge, moss on steps
    for k in range(6):
        a = 3.6 + k * 0.22
        bent_limb(bm, col, [Vector((math.cos(a) * 1.9, math.sin(a) * 1.9, base + 2.9)), Vector((math.cos(a) * 2.25, math.sin(a) * 2.25, base + 2.4)),
                            Vector((math.cos(a) * 2.3, math.sin(a) * 2.3, base + 1.2 - rnd.uniform(0, 0.6)))], 0.04, 0.02, MOSS_D, segs=4)
    for i, a in enumerate((0.4, 1.9, 3.3, 4.6)):
        moss_cap(bm, col, (math.cos(a) * 2.9, math.sin(a) * 2.9, 0.62), 0.4, (1.3, 1.1, 0.25), seed=i)
    # offerings: gold coins + a toppled brazier at the doorway
    for k in range(7):
        disc(bm, col, (rnd.uniform(-0.6, 0.6), -1.95 - rnd.uniform(0, 0.3), base + 0.02), 0.06, 0.02, GOLD_L if k % 2 else GOLD_D, segs=8)
    disc(bm, col, (0.9, -1.9, base + 0.2), 0.22, 0.4, IRON_D, segs=8, axis='X', rot=0.6, r_top=0.12)
    return bm_to_obj(bm, 'landmark_temple', coll)


def make_bridge(coll):
    """the walkable crossing, 8 m along Y (the game stretches it per crossing). Deck surface follows the game's
    walkHeight: 0.22 + 0.35*cos(along/(L/2)*pi/2) above the origin (origin sits at y=0.02), so the hero's feet
    land on the planks. Weathered: rope-and-post rails, a few planks missing at the edges, one rail snapped."""
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(17)
    L = 8.0

    def deck_z(y):
        return 0.2 + 0.35 * math.cos((y / (L / 2)) * math.pi / 2)
    # two curved stringers
    for x in (-0.95, 0.95):
        prev = None
        for k in range(9):
            y = -L / 2 + k * L / 8
            p = Vector((x, y, deck_z(y) - 0.16))
            if prev:
                limb(bm, col, prev, p, 0.11, 0.11, WOOD_D, segs=4)
            prev = p
    # planks: 18 across, irregular tones/lengths; edge planks occasionally short (never a hole in the walk line)
    n = 18
    for i in range(n):
        y = -L / 2 + (i + 0.5) * L / n
        slope = math.atan(-0.35 * math.pi / L * math.sin((y / (L / 2)) * math.pi / 2))
        ln = 2.3 if rnd.random() > 0.2 else 1.7
        off = 0 if ln > 2 else rnd.choice((-0.3, 0.3))
        plank(bm, col, (off, y, deck_z(y)), ln, w=L / n - 0.05, t=0.09, rgb=WOOD_GREY if rnd.random() < 0.35 else (WOOD_M if i % 2 else WOOD_L),
              rz=math.pi / 2, rx=0, seed=i)
        bm_last = None
    # pilings into the water + rail posts
    for x in (-1.15, 1.15):
        for k, y in enumerate((-L / 2, -L / 4, 0.0, L / 4, L / 2)):
            z = deck_z(y)
            if k in (0, 4):
                limb(bm, col, (x, y, -1.0), (x, y, z + 1.05), 0.13, 0.11, WOOD_D, segs=6, seed=k)
                disc(bm, col, (x, y, z + 1.08), 0.13, 0.08, WOOD_L, segs=6, r_top=0.06)
            else:
                limb(bm, col, (x, y, z - 0.25), (x + rnd.uniform(-0.04, 0.04), y, z + 0.95), 0.07, 0.06, WOOD_D, segs=6, seed=k + 5)
            if 0 < k < 4:
                limb(bm, col, (x * 0.9, y, -1.0), (x * 0.85, y, z - 0.2), 0.1, 0.09, WOOD_D, segs=6)  # piling under the deck
        # rope rail: sagging segments between posts; one span snapped on the +x side
        ys = (-L / 2, -L / 4, 0.0, L / 4, L / 2)
        for k in range(4):
            if x > 0 and k == 2:
                a = Vector((x, ys[k], deck_z(ys[k]) + 0.9))
                limb(bm, col, a, a + Vector((0.1, 0.5, -0.8)), 0.025, 0.025, ROPE, segs=3)
                b = Vector((x, ys[k + 1], deck_z(ys[k + 1]) + 0.9))
                limb(bm, col, b, b + Vector((0.1, -0.4, -0.75)), 0.025, 0.025, ROPE, segs=3)
                continue
            a = Vector((x, ys[k], deck_z(ys[k]) + 0.9))
            b = Vector((x, ys[k + 1], deck_z(ys[k + 1]) + 0.9))
            prev = a
            for q in range(1, 5):
                t = q / 4
                p = a.lerp(b, t) + Vector((0, 0, -0.18 * math.sin(math.pi * t)))
                limb(bm, col, prev, p, 0.03, 0.03, ROPE, segs=4)
                prev = p
    # lanterns hanging from the end posts on the near bank
    for x in (-1.15, 1.15):
        y = -L / 2
        z = deck_z(y) + 1.1
        limb(bm, col, (x, y, z - 0.1), (x, y - 0.3, z - 0.1), 0.025, 0.025, IRON_D, segs=4)
        disc(bm, col, (x, y - 0.3, z - 0.42), 0.08, 0.22, GLOW, segs=6, lo=1.0)
        disc(bm, col, (x, y - 0.3, z - 0.27), 0.11, 0.08, IRON_D, segs=6, r_top=0.02)
    for k in range(3):  # moss on piling tops
        moss_cap(bm, col, ((-1.15, 1.15, -1.15)[k], (L / 2, L / 2, -L / 2)[k], deck_z(L / 2) + 1.12), 0.14, seed=k)
    return bm_to_obj(bm, 'landmark_bridge', coll)
