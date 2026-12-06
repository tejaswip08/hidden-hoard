# Hidden Hoard art pass 2: "premium stylized" vegetation, rocks and ground (reference: lush painted iso forest).
# exec'd after forest_art.py; overrides trees, bushes, rocks, ferns, grass and flowers, keeping mesh names.
#
# Core ideas, per the reference:
#  * crowns = many small faceted clumps grouped into lobes (cauliflower silhouette, hundreds of facets catch light)
#  * baked ambient occlusion: clumps deep inside a crown / facing inward / facing down go dark
#  * hue shifts with light: shaded facets cool blue-green, sunlit facets warm yellow-lime
#    (vertex colour stays <= 1 and the game's per-tree green tint multiplies on top)
#  * thick, twisting visible limbs between lobes
import math
import random

import bmesh
from mathutils import Vector

# warmer, lighter bark so trunks and limbs read as rich brown under the canopy shadow (not black)
BARK_D, BARK_M, BARK_L = srgb(0x74492F), srgb(0x96613C), srgb(0xB07A4C)
SUN = Vector((-14, -10, 26)).normalized()   # game sunOffset (-14, 26, 10) in Blender axes
SHADE_HUE = Vector((0.55, 0.74, 0.92))      # cool, slightly blue
LIGHT_HUE = Vector((1.0, 0.97, 0.66))       # warm, yellow


def lit_colour(n, p, centre, radius, k=1.0, ao_floor=0.45):
    """baked lighting for a foliage facet: AO from depth in the crown + facing, then a warm/cool hue ramp"""
    out = p - centre
    depth = min(1.0, out.length / max(radius, 1e-3))
    outward = n.dot(out.normalized()) if out.length > 1e-4 else 0.0
    ao = ao_floor + (1 - ao_floor) * smooth(0.25, 0.95, depth) * (0.55 + 0.45 * max(0.0, outward))
    if n.z < -0.3:
        ao *= 0.72
    light = max(0.0, n.dot(SUN)) * 0.8 + max(0.0, n.z) * 0.2
    t = max(0.0, min(1.0, light * ao * 1.25))
    hue = SHADE_HUE.lerp(LIGHT_HUE, t)
    val = (0.6 + 0.5 * light) * ao * k
    return [max(0.0, min(1.0, hue[i] * val)) for i in range(3)]


def clump_points(c, r, sc, seed, n=12):
    return blob_pts(c, r, sc, n=n, seed=seed, flat=0.35, rough=0.08)


def add_clump(bm, col, c, r, centre, radius, seed, sc=(1, 1, 0.85), k=1.0, n=12):
    tmp = bmesh.new()
    vs = [tmp.verts.new(p) for p in clump_points(c, r, sc, seed, n)]
    bmesh.ops.convex_hull(tmp, input=vs)
    bmesh.ops.delete(tmp, geom=[v for v in tmp.verts if not v.link_faces], context='VERTS')
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces[:])
    rnd = random.Random(seed)
    kk = k * rnd.uniform(0.93, 1.06)
    c2 = tmp.loops.layers.float_color.new('Col')
    for f in tmp.faces:
        f.smooth = False
        rgb = lit_colour(f.normal, f.calc_center_median(), centre, radius, kk)
        for lp in f.loops:
            lp[c2] = (*rgb, 1)
    merge(bm, tmp, col)


def lobe(bm, col, c, R, sc, centre, radius, rnd, count, cr=(0.32, 0.5), k=1.0, n=12):
    """a lobe of foliage: clumps on a squashed shell (outer, lit) plus a couple of core clumps (dark filler)"""
    c = Vector(c)
    ga = math.pi * (3 - math.sqrt(5))
    for i in range(count):
        y = 1 - 1.45 * (i + 0.5) / count          # skip the very bottom of the shell -> flat-ish underside
        rr = math.sqrt(max(0.0, 1 - y * y))
        a = i * ga + rnd.uniform(-0.4, 0.4)
        d = Vector((math.cos(a) * rr * sc[0], math.sin(a) * rr * sc[1], y * sc[2]))
        p = c + d * R * rnd.uniform(0.82, 1.0)
        add_clump(bm, col, p, R * rnd.uniform(*cr), centre, radius, rnd.randint(0, 99999), k=k, n=n)
    for j in range(2):
        add_clump(bm, col, c + Vector((rnd.uniform(-0.2, 0.2), rnd.uniform(-0.2, 0.2), -0.1)) * R, R * 0.62, centre, radius,
                  rnd.randint(0, 99999), sc=(1.1, 1.1, 0.75), k=k * 0.9, n=12)


# species: lobes (centre, R, scale) — branches grow into each lobe, gaps between lobes show the limbs
def tree_spec(v):
    if v == 0:   # broad oak: heavy wide crown of five lobes
        return [((0, 0, 3.9), 1.25, (1.15, 1.15, 0.85)), ((1.35, 0.45, 3.35), 1.0, (1, 1, 0.85)),
                ((-1.3, -0.5, 3.45), 1.05, (1, 1, 0.85)), ((0.35, 1.3, 3.25), 0.92, (1, 1, 0.85)),
                ((-0.4, -1.3, 3.2), 0.9, (1, 1, 0.85))]
    if v == 1:   # tall round tree: three stacked lobes, narrow
        return [((0, 0, 2.9), 1.05, (1, 1, 0.9)), ((0.15, 0.1, 4.05), 0.95, (1, 1, 0.9)), ((-0.05, 0, 5.0), 0.7, (1, 1, 0.95))]
    if v == 2:   # spreading umbrella: flattened lobes high on forked limbs
        return [((0.1, 0, 4.2), 1.2, (1.3, 1.3, 0.6)), ((1.7, 0.4, 3.8), 0.95, (1.25, 1.25, 0.6)),
                ((-1.6, -0.35, 3.85), 1.0, (1.25, 1.25, 0.6)), ((0.2, -1.55, 3.7), 0.85, (1.25, 1.25, 0.6)),
                ((-0.3, 1.5, 3.75), 0.85, (1.25, 1.25, 0.6))]
    if v == 3:   # young round tree: one big lobe + two side lobes
        return [((0, 0, 3.2), 1.3, (1.05, 1.05, 0.95)), ((1.05, 0.3, 2.8), 0.8, (1, 1, 0.9)), ((-0.9, -0.45, 2.9), 0.78, (1, 1, 0.9))]
    # v == 4: windswept, leaning crown with a trailing lobe
    return [((0.9, 0.2, 3.5), 1.15, (1.15, 1.0, 0.85)), ((2.05, 0.6, 3.0), 0.85, (1.1, 1.0, 0.8)),
            ((-0.35, -0.3, 3.0), 0.8, (1.05, 1.0, 0.85)), ((1.2, -0.85, 4.1), 0.7, (1, 1, 0.9))]


def make_canopy_faceted(v, coll, far=False):
    rnd = random.Random(5100 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    spec = tree_spec(v)
    pts = [Vector(c) for c, _, _ in spec]
    centre = sum(pts, Vector()) / len(pts)
    radius = max((p - centre).length + R * max(s) for (p, R, s) in [(Vector(c), R, s) for c, R, s in spec])
    for i, (c, R, sc) in enumerate(spec):
        k = rnd.uniform(0.92, 1.05)          # per-lobe value variation (natural colour change between clusters)
        if far:
            lobe(bm, col, c, R, sc, centre, radius, rnd, 4, cr=(0.55, 0.7), k=k, n=12)
        else:
            lobe(bm, col, c, R, sc, centre, radius, rnd, int(6 + R * 4), cr=(0.44, 0.6), k=k, n=16)
    return bm_to_obj(bm, f'canopy_far_{v}' if far else f'canopy_{v}', coll)


def make_trunk_faceted(v, coll):
    """thick twisting trunk, buttress roots, and a limb into every lobe that forks into twigs"""
    rnd = random.Random(6950 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    spec = tree_spec(v)
    main = Vector(spec[0][0])
    top_z = main.z - spec[0][1] * spec[0][2][2] * 0.55
    fork_z = 1.6 if v in (0, 2, 4) else 2.2
    lean = Vector((main.x * 0.5, main.y * 0.5, 0))
    pts = []
    for i in range(6):
        t = i / 5
        z = -0.15 + t * (top_z + 0.15)
        wob = Vector((math.sin(t * 3.4 + v * 1.7) * 0.16, math.cos(t * 2.6 + v) * 0.13, 0)) * (1 - t * 0.6)
        pts.append(Vector((0, 0, z)) + lean * (t ** 1.5) + wob)
    r0 = 0.36 if v != 1 else 0.3
    bent_limb(bm, col, pts, r0, 0.16, BARK_M, segs=7, seed=v)
    for i in range(3):  # bark ridges
        a = i * math.tau / 3 + v
        bent_limb(bm, col, [Vector((math.cos(a) * r0 * 0.92, math.sin(a) * r0 * 0.92, -0.05)),
                            pts[2] + Vector((math.cos(a + 0.6) * r0 * 0.7, math.sin(a + 0.6) * r0 * 0.7, 0)),
                            pts[3] + Vector((math.cos(a + 1.0) * r0 * 0.5, math.sin(a + 1.0) * r0 * 0.5, 0))], 0.07, 0.035, BARK_D, segs=4, seed=i)
    for i in range(6):  # buttress roots arching into the ground
        a = i * math.tau / 6 + rnd.uniform(-0.25, 0.25) + v
        L = rnd.uniform(0.7, 1.15)
        bent_limb(bm, col, [Vector((0, 0, 0.55)), Vector((math.cos(a) * L * 0.45, math.sin(a) * L * 0.45, 0.25)),
                            Vector((math.cos(a) * L * 0.8, math.sin(a) * L * 0.8, 0.05)), Vector((math.cos(a) * L * 1.1, math.sin(a) * L * 1.1, -0.1))],
                  0.18, 0.04, BARK_L if i % 2 else BARK_M, segs=5, seed=i)
    # limbs: each from a fork point on the trunk into a lobe, then two twigs inside it
    fork = min(pts, key=lambda p: abs(p.z - fork_z))
    for i, (c, R, sc) in enumerate(spec):
        c = Vector(c)
        base = fork if i else pts[-1]
        if i == 0 and v != 2:
            continue
        mid = base.lerp(c, 0.5) + Vector((rnd.uniform(-0.15, 0.15), rnd.uniform(-0.15, 0.15), -0.1))
        end = c - Vector((0, 0, R * sc[2] * 0.15))
        bent_limb(bm, col, [base, mid, end], 0.19, 0.07, BARK_M, segs=6, seed=10 + i)
        for j in range(2):
            a = rnd.uniform(0, math.tau)
            limb(bm, col, mid.lerp(end, 0.6), end + Vector((math.cos(a) * R * 0.6, math.sin(a) * R * 0.6, R * 0.3)), 0.06, 0.02, BARK_L, segs=4, seed=20 + i * 3 + j)
    if v == 0:
        disc(bm, col, (pts[2].x, pts[2].y - r0 * 0.92, pts[2].z), 0.12, 0.06, VOID, segs=6, axis='Y')
    return bm_to_obj(bm, f'trunk_{v}', coll)


def make_bush(coll):
    """round shrub: two lobes of faceted clumps + a few leaf spikes poking out"""
    rnd = random.Random(8800)
    bm = bmesh.new()
    col = color_layer(bm)
    centre, radius = Vector((0, 0, 0.45)), 0.75
    lobe(bm, col, (0, 0, 0.5), 0.5, (1.15, 1.15, 0.85), centre, radius, rnd, 8, cr=(0.4, 0.55), n=14)
    lobe(bm, col, (0.42, 0.25, 0.36), 0.32, (1.1, 1.1, 0.85), centre, radius, rnd, 6, cr=(0.32, 0.46), k=0.95)
    return bm_to_obj(bm, 'bush_0', coll)


def leaf_blade(bm, col, base, ang, length, width, rise, droop, dark, light, segs=5, fold=0.35, twist=0.0):
    """a strap leaf with a folded midrib (V cross-section), arching up then drooping; colour ramps base->tip"""
    d = Vector((math.cos(ang), math.sin(ang), 0))
    sd = Vector((-d.y, d.x, 0))
    rows = []
    for s in range(segs + 1):
        t = s / segs
        z = rise * math.sin(t * math.pi * 0.6) - droop * t * t
        w = width * math.sin(math.pi * min(1.0, 0.12 + t * 0.95)) * (1 - 0.85 * t ** 3)
        c = Vector(base) + d * (t * length) + Vector((0, 0, z))
        sw = sd * w * (1 + twist * t)
        rows.append((bm.verts.new(c + sw - Vector((0, 0, w * fold))), bm.verts.new(c + Vector((0, 0, w * 0.15))), bm.verts.new(c - sw - Vector((0, 0, w * fold)))))
    for s in range(segs):
        a, b = rows[s], rows[s + 1]
        t = (s + 0.5) / segs
        for side, f in enumerate((bm.faces.new((a[0], b[0], b[1], a[1])), bm.faces.new((a[1], b[1], b[2], a[2])))):
            k = 0.82 if side else 1.0                       # the two halves of the fold catch light differently
            rgb = [min(1.0, x * k) for x in lerp(dark, light, t ** 0.8)]
            paint_face(f, col, rgb)
            f.smooth = False


def make_fern(coll):
    """tropical spiky plant (like the reference's riverbank palms): two rings of long arching folded leaves"""
    rnd = random.Random(3300)
    bm = bmesh.new()
    col = color_layer(bm)
    D, Lg = srgb(0x1F5E22), srgb(0x9BD13F)
    for ring, (n, L, rise, droop, w) in enumerate(((9, 1.25, 0.9, 0.75, 0.11), (7, 0.9, 1.05, 0.45, 0.09))):
        for i in range(n):
            a = i * math.tau / n + ring * 0.35 + rnd.uniform(-0.12, 0.12)
            leaf_blade(bm, col, (0, 0, 0.05 + ring * 0.08), a, L * rnd.uniform(0.85, 1.1), w, rise * rnd.uniform(0.85, 1.1),
                       droop * rnd.uniform(0.8, 1.2), D, Lg, segs=5)
    for i in range(3):  # upright young shoots in the centre
        a = i * math.tau / 3
        leaf_blade(bm, col, (0, 0, 0.1), a, 0.35, 0.06, 1.1, 0.0, D, Lg, segs=3)
    return bm_to_obj(bm, 'fern', coll)


def make_grass(coll):
    """tuft of 5 bent two-segment blades, dark at the root, light at the tip (10 tris)"""
    rnd = random.Random(4400)
    bm = bmesh.new()
    col = color_layer(bm)
    D, Lg = srgb(0x4F8A26), srgb(0xB8D850)
    for i in range(5):
        a = i * math.tau / 5 + rnd.uniform(-0.3, 0.3)
        d = Vector((math.cos(a), math.sin(a), 0))
        side = Vector((-d.y, d.x, 0)) * 0.025
        h = rnd.uniform(0.18, 0.3)
        b0 = d * 0.03
        mid = d * 0.07 + Vector((0, 0, h * 0.55))
        tip = d * rnd.uniform(0.14, 0.2) + Vector((0, 0, h))
        v0, v1, v2, v3, v4 = (bm.verts.new(b0 - side), bm.verts.new(b0 + side), bm.verts.new(mid - side * 0.6), bm.verts.new(mid + side * 0.6), bm.verts.new(tip))
        f1 = bm.faces.new((v0, v1, v3, v2))
        f2 = bm.faces.new((v2, v3, v4))
        paint_face(f1, col, lerp(D, Lg, 0.3))
        paint_face(f2, col, Lg)
    return bm_to_obj(bm, 'grass', coll)


def make_flower(coll):
    """daisy: stem, two leaves, six angular petals (tinted per instance), golden heart"""
    bm = bmesh.new()
    col = color_layer(bm)
    limb(bm, col, (0, 0, 0), (0.01, 0, 0.2), 0.012, 0.01, srgb(0x4E8A22), segs=4)
    for a in (0.4, 3.3):
        leaf_blade(bm, col, (0, 0, 0.03), a, 0.12, 0.03, 0.06, 0.02, srgb(0x3E7A22), srgb(0x7DB534), segs=2)
    for i in range(6):
        a = i * math.tau / 6
        tip = Vector((math.cos(a) * 0.08, math.sin(a) * 0.08, 0.21))
        sd = Vector((-math.sin(a), math.cos(a), 0)) * 0.025
        base = Vector((0.01, 0, 0.215))
        f = bm.faces.new((bm.verts.new(base), bm.verts.new(base.lerp(tip, 0.5) + sd), bm.verts.new(tip), bm.verts.new(base.lerp(tip, 0.5) - sd)))
        paint_face(f, col, [1, 1, 1] if i % 2 else [0.9, 0.9, 0.9])
    hull(bm, col, blob_pts((0.01, 0, 0.225), 0.03, (1, 1, 0.6), n=8, seed=1), srgb(0xFFC23A), lo=0.85, hi=1.05)
    return bm_to_obj(bm, 'flower', coll)


# ------------------------------------------------------------------ rocks (replace the imported KayKit rocks)
ROCK_A, ROCK_B, ROCK_C = srgb(0xA49C92), srgb(0x8A847E), srgb(0xB6AEA2)


def sculpted_rock(bm, col, c, r, sc, seed, rgb=ROCK_A, moss=0.0, n=26, flat=0.45):
    """irregular faceted boulder: hull of a jittered point cloud (mixed facet sizes), a few 'cut' planes
    flatten it like a cleaved stone, per-face value variation, AO toward the ground, optional moss on top facets"""
    rnd = random.Random(seed)
    pts = blob_pts(c, r, sc, n=n, seed=seed, flat=flat, rough=0.26)
    for _ in range(3):  # cleave: push points onto a random plane -> big flat facets next to small ones
        nrm = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.0, 1))).normalized()
        lim = r * rnd.uniform(0.55, 0.75)
        for p in pts:
            dd = (p - Vector(c)).dot(nrm)
            if dd > lim:
                p -= nrm * (dd - lim)
    tmp = bmesh.new()
    vs = [tmp.verts.new(p) for p in pts]
    bmesh.ops.convex_hull(tmp, input=vs)
    bmesh.ops.delete(tmp, geom=[v for v in tmp.verts if not v.link_faces], context='VERTS')
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces[:])
    c2 = tmp.loops.layers.float_color.new('Col')
    z0 = Vector(c).z - r * sc[2] * flat
    z1 = Vector(c).z + r * sc[2]
    for f in tmp.faces:
        f.smooth = False
        nn = f.normal
        h = smooth(z0, z1, f.calc_center_median().z)
        light = max(0.0, nn.dot(SUN)) * 0.75 + max(0.0, nn.z) * 0.25
        k = (0.5 + 0.55 * light) * (0.62 + 0.38 * h) * rnd.uniform(0.9, 1.08)
        base = rgb
        if moss and nn.z > 0.55 and rnd.random() < moss + 0.4 * h:
            base = lerp(MOSS_D, MOSS_L, rnd.random())
            k = 0.7 + 0.35 * light
        hue = SHADE_HUE.lerp(Vector((1.02, 0.98, 0.9)), light)
        rgb2 = [max(0.0, min(1.0, base[i] * k * hue[i])) for i in range(3)]
        for lp in f.loops:
            lp[c2] = (*rgb2, 1)
    merge(bm, tmp, col)


def make_rock_variant(name):
    bm = bmesh.new()
    col = color_layer(bm)
    if name == 'rock_0':      # medium boulder with a smaller companion
        sculpted_rock(bm, col, (0, 0, 0.42), 0.6, (1.15, 0.95, 0.85), 11, ROCK_A, moss=0.15)
        sculpted_rock(bm, col, (0.62, 0.3, 0.16), 0.26, (1.1, 1, 0.8), 12, ROCK_B, n=16)
    elif name == 'rock_1':    # tall mossy boulder
        sculpted_rock(bm, col, (0, 0, 0.55), 0.55, (0.95, 0.9, 1.25), 21, ROCK_B, moss=0.45)
        sculpted_rock(bm, col, (-0.5, -0.25, 0.14), 0.24, (1.1, 1, 0.75), 22, ROCK_A, moss=0.3, n=14)
    else:                     # river stones: a low cluster of rounded flat rocks
        for i, (x, y, r) in enumerate(((0, 0, 0.42), (0.55, 0.25, 0.28), (-0.45, 0.32, 0.24), (0.2, -0.45, 0.2))):
            sculpted_rock(bm, col, (x, y, r * 0.45), r, (1.25, 1.05, 0.6), 31 + i, ROCK_C if i % 2 else ROCK_A, n=16, flat=0.6)
    return bm_to_obj(bm, name, c_props)


def kaykit(src, name, **kw):  # noqa: F811 — the layout's rock_N names now get hand-made sculpted rocks
    return make_rock_variant(name)


def make_stone(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    sculpted_rock(bm, col, (0, 0, 0.06), 0.5, (1.15, 1.0, 0.3), 41, ROCK_C, n=18, flat=0.7)
    return bm_to_obj(bm, 'stone', coll)


# the generic stone helper (cottage footing, cave, ruins, campfire...) now uses the sculpted look too
def stone(bm, col, c, r, sc=(1, 1, 0.75), rgb=None, seed=0, n=14, flat=0.55):
    sculpted_rock(bm, col, c, r, sc, seed, rgb or (ST_M if seed % 3 else ST_L), moss=0.08, n=max(n, 14), flat=flat)


# ------------------------------------------------------------------ ground: richer greens, darker under the forest
G1, G2, G3 = srgb(0x8FBE3A), srgb(0x6FA531), srgb(0xB4D046)
DARK = srgb(0x3F7A2A)
DIRT, DIRT2 = srgb(0xC49A62), srgb(0xA67A48)
BANK, BANK2 = srgb(0x9C6B3E), srgb(0x7A5232)
BED = srgb(0x1A7FA0)


def ground_color(x, z):
    n = noise.noise(Vector((x * 0.09, z * 0.09, 5.0)))
    n2 = noise.noise(Vector((x * 0.6, z * 0.6, 9.0)))
    n3 = noise.noise(Vector((x * 1.7, z * 1.7, 3.0)))
    c = lerp(lerp(G2, G1, 0.5 + 0.5 * n), G3, max(0.0, n2) * 0.55)
    c = lerp(c, DARK, canopy_shade(x, z) * (0.72 + 0.15 * n2))           # forest floor AO
    c = [ch * (0.94 + 0.08 * n3) for ch in c]                              # fine mottling
    ps = path_s(x, z)
    c = lerp(c, lerp(DIRT, DIRT2, 0.5 + 0.5 * n2), 1 - smooth(-0.25, 0.4, ps))
    s = water_s(x, z)
    c = lerp(c, lerp(BANK, BANK2, 0.5 + 0.5 * n2), 1 - smooth(-0.05, 0.45, s))
    c = lerp(c, BED, 1 - smooth(-0.9, -0.45, s))
    return c


_height_v1 = height


def height(x, z):
    """same layout heights + gentle mounds and hollows on dry land (walkable, a few dm at most)"""
    h = _height_v1(x, z)
    s = water_s(x, z)
    if s > 0.8 and path_s(x, z) > 0.3:
        bump = 0.22 * noise.noise(Vector((x * 0.21, z * 0.21, 7.7))) + 0.06 * noise.noise(Vector((x * 0.8, z * 0.8, 1.1)))
        h += bump * smooth(0.8, 3.0, s) * smooth(0.3, 1.5, path_s(x, z))
    return h


def build_water(coll):
    """water surface with vertex colour = shore factor (r: 1 at the bank, 0 mid-river) for the game's shader"""
    bm = grid(W['x1'] - W['x0'] + 8, W['z1'] - W['z0'] + 8, 0, 0, 0.5)
    dead = [f for f in bm.faces if water_s(f.calc_center_median().x, -f.calc_center_median().y) > 0.45]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    for v in bm.verts:
        v.co.z = -0.32
    col = color_layer(bm)
    for f in bm.faces:
        for lp in f.loops:
            s = water_s(lp.vert.co.x, -lp.vert.co.y)
            k = smooth(-1.6, 0.2, s)
            lp[col] = (k, k, k, 1)
    # a vertex-colour material, so the glTF exporter actually writes the shore factor
    return bm_to_obj(bm, 'water', coll, mat('water_vc', vc=True, rough=0.05))


def make_pine(v, coll):
    """(name kept for the layout) a tall dark-green 'cypress' built from stacked clump lobes on a straight trunk,
    colour baked in (these are not tinted by the game) so it sits in the same painted style as the round trees"""
    rnd = random.Random(7300 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    bent_limb(bm, col, [Vector((0, 0, -0.15)), Vector((0.04, 0.02, 1.5)), Vector((0.06, 0.0, 3.6))], 0.28, 0.1, BARK_M, segs=7, seed=v)
    for i in range(5):
        a = i * math.tau / 5 + v
        bent_limb(bm, col, [Vector((0, 0, 0.45)), Vector((math.cos(a) * 0.4, math.sin(a) * 0.4, 0.15)), Vector((math.cos(a) * 0.8, math.sin(a) * 0.8, -0.1))], 0.14, 0.04, BARK_D, segs=5, seed=i)
    tiers = [(1.7, 1.05), (2.6, 0.95), (3.45, 0.8), (4.25, 0.62), (4.9, 0.42)] if v == 0 else [(1.8, 0.9), (2.7, 0.85), (3.6, 0.72), (4.45, 0.58), (5.2, 0.42), (5.8, 0.28)]
    centre, radius = Vector((0, 0, 3.4)), 3.0
    start = len(bm.faces)
    for z, R in tiers:
        lobe(bm, col, (rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05), z), R, (1, 1, 0.75), centre, radius, rnd, int(5 + R * 4), cr=(0.42, 0.58), n=14)
    cl = bm.loops.layers.float_color.get('Col')
    G = srgb(0x3E8A3C)
    bm.faces.ensure_lookup_table()
    for f in bm.faces[start:]:
        for lp in f.loops:
            c = lp[cl]
            lp[cl] = (min(1, c[0] * G[0] * 1.9), min(1, c[1] * G[1] * 1.5), min(1, c[2] * G[2] * 1.7), 1)
    return bm_to_obj(bm, f'pine_{v}', coll)
