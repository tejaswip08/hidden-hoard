# Hidden Hoard: faceted low-poly trees and abandoned-forest props.
# Loaded by build_world.py (exec'd into its namespace, so it uses that file's helpers:
# part_box, part_cone, part_sphere, add_limb, merge, shade_faces, jitter, srgb, bm_to_obj, color_layer).
# Every prop is one vertex-coloured mesh standing on its origin, in metres.
import math
import random

import bmesh
from mathutils import Matrix, Vector

BONE = srgb(0xE6DFC8)
WOODD, WOODL = srgb(0x7A5130), srgb(0xA9773F)
PLANK, PLANK2 = srgb(0xB98548), srgb(0x94673A)
IRON = srgb(0x4B4540)
ROCKC, ROCKD = srgb(0x9E9A92), srgb(0x7E7A73)
MOSSC = srgb(0x6F9A34)
CLOTH = srgb(0xD9C9A0)
GLOWY = srgb(0xFFE08A)
CRYS1, CRYS2 = srgb(0x6FF0FF), srgb(0xB58CFF)
FIRE1, FIRE2 = srgb(0xFF8A2A), srgb(0xFFD54A)
LEAFD = srgb(0x2F6B2C)


# ------------------------------------------------------------------ faceted trees
# Each variant is a list of foliage clusters (centre, radius, (sx, sy, sz)). The trunk's
# branches grow into the same clusters, so trunk_v and canopy_v always match.
def tree_spec(v):
    if v == 0:   # broad, round crown made of layered clusters
        return [((0, 0, 3.0), 1.25, (1.1, 1.1, 0.8)), ((1.1, 0.3, 2.6), 0.9, (1, 1, 0.8)), ((-1.0, -0.4, 2.7), 0.95, (1, 1, 0.8)),
                ((0.2, 1.0, 2.5), 0.85, (1, 1, 0.8)), ((-0.3, -1.0, 2.4), 0.8, (1, 1, 0.8)), ((0.1, 0.1, 3.9), 0.75, (1, 1, 0.8))]
    if v == 1:   # tall oval crown in three tiers
        return [((0, 0, 2.4), 1.0, (1, 1, 0.75)), ((0.3, 0.2, 3.3), 0.95, (1, 1, 0.8)), ((-0.2, -0.1, 4.2), 0.75, (1, 1, 0.9)),
                ((0.7, -0.4, 2.9), 0.6, (1, 1, 0.8)), ((-0.6, 0.5, 3.6), 0.55, (1, 1, 0.8))]
    if v == 2:   # wide umbrella, flat layered pads
        return [((0, 0, 3.0), 1.5, (1.25, 1.25, 0.55)), ((1.5, 0.4, 2.7), 0.95, (1.2, 1.2, 0.6)), ((-1.5, -0.3, 2.75), 1.0, (1.2, 1.2, 0.6)),
                ((0.3, -1.4, 2.6), 0.85, (1.2, 1.2, 0.6)), ((-0.2, 1.4, 2.65), 0.85, (1.2, 1.2, 0.6)), ((0.2, 0.2, 3.6), 0.8, (1.1, 1.1, 0.55))]
    if v == 3:   # two-tier layered tree (like the reference's stacked canopies)
        return [((0, 0, 2.2), 1.35, (1.15, 1.15, 0.6)), ((0.9, 0.4, 2.0), 0.8, (1.1, 1.1, 0.6)), ((-0.9, -0.5, 2.1), 0.8, (1.1, 1.1, 0.6)),
                ((0.2, 0.1, 3.4), 1.0, (1.05, 1.05, 0.65)), ((0.0, 0.0, 4.3), 0.6, (1, 1, 0.8))]
    # v == 4: asymmetric, leaning crown with a side branch
    return [((0.8, 0.2, 3.0), 1.15, (1.1, 1.1, 0.8)), ((1.8, 0.6, 2.5), 0.8, (1, 1, 0.8)), ((-0.6, -0.3, 2.4), 0.75, (1, 1, 0.8)),
            ((1.0, -0.8, 3.6), 0.7, (1, 1, 0.8)), ((-1.3, 0.4, 2.0), 0.55, (1, 1, 0.8))]


def facet_cluster(bm, col, center, r, scale, rnd, sub=1, zr=(1.5, 4.8)):
    """an angular foliage cluster: a jittered icosphere, flat shaded, light on top and dark below"""
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=sub + 1, radius=r)
    for v in tmp.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
        v.co += Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.6, 1))) * r * 0.16
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector(center))
    c2 = tmp.loops.layers.float_color.new('Col')
    for f in tmp.faces:
        f.smooth = False
        up = f.normal.z
        ht = smooth(zr[0], zr[1], f.calc_center_median().z)
        k = 0.5 + 0.32 * max(0.0, up) + 0.25 * ht + rnd.uniform(-0.07, 0.07)
        k = max(0.38, min(1.0, k))
        paint_face(f, c2, [k, k, k])
    merge(bm, tmp, col)


def make_canopy_faceted(v, coll, far=False):
    rnd = random.Random(900 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    spec = tree_spec(v)
    if far:
        spec = sorted(spec, key=lambda c: -c[1])[:3]
    for center, r, sc in spec:
        facet_cluster(bm, col, center, r, sc, rnd, sub=0 if far else 1)
        if not far:  # small satellite tufts break up the silhouette
            for _ in range(2):
                a = rnd.uniform(0, math.tau)
                off = Vector((math.cos(a), math.sin(a), rnd.uniform(-0.3, 0.2))) * r * 0.95
                facet_cluster(bm, col, Vector(center) + off, r * rnd.uniform(0.35, 0.5), sc, rnd, sub=0)
    return bm_to_obj(bm, f'canopy_far_{v}' if far else f'canopy_{v}', coll)


def make_trunk_faceted(v, coll):
    rnd = random.Random(950 + v)
    bm = bmesh.new()
    col = color_layer(bm)
    spec = tree_spec(v)
    top = Vector((spec[0][0][0] * 0.5, spec[0][0][1] * 0.5, spec[0][0][2] - 0.6))
    add_limb(bm, col, Vector((0, 0, -0.1)), top, 0.26, 0.15, BARK, segs=6)
    for i in range(4):  # root flare
        a = i * math.tau / 4 + 0.4
        add_limb(bm, col, Vector((0, 0, 0.3)), Vector((math.cos(a) * 0.5, math.sin(a) * 0.5, -0.05)), 0.11, 0.04, BARK, segs=5)
    for center, r, _ in spec[1:]:  # branches reach into each cluster, visible below the leaves
        base = Vector((0, 0, rnd.uniform(1.3, 1.9))) + (top - Vector((0, 0, 0))) * 0.2
        end = Vector(center) - Vector((0, 0, r * 0.35))
        add_limb(bm, col, base, end, 0.1, 0.05, BARK, segs=5)
    return bm_to_obj(bm, f'trunk_{v}', coll)


# ------------------------------------------------------------------ small helpers
def cyl(bm, col, a, b, r, rgb, segs=8):
    add_limb(bm, col, Vector(a), Vector(b), r, r, rgb, segs=segs)


def rock_lump(bm, col, center, r, sc=(1, 1, 0.8), rgb=ROCKC, seed=0, sub=1):
    rnd = random.Random(seed)
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=sub + 1, radius=r)
    for v in tmp.verts:
        v.co.x *= sc[0]
        v.co.y *= sc[1]
        v.co.z *= sc[2]
        v.co += Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * r * 0.14
        v.co.z = max(v.co.z, -r * sc[2] * 0.3)
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector(center))
    c2 = tmp.loops.layers.float_color.new('Col')
    shade_faces(tmp, c2, rgb, lo=0.6, hi=1.08, zmin=center[2] - r, zmax=center[2] + r, var=0.05, seed=seed)
    for f in tmp.faces:
        f.smooth = False
    merge(bm, tmp, col)


def plank_row(bm, col, center, length, width, n, axis, z, rot=0.0, gap=0.04, tones=(PLANK, PLANK2)):
    for i in range(n):
        t = (i + 0.5) / n - 0.5
        off = t * width
        c = (center[0] + (off if axis == 'x' else 0), center[1] + (off if axis == 'y' else 0), z)
        size = (width / n - gap, length, 0.08) if axis == 'x' else (length, width / n - gap, 0.08)
        part_box(bm, col, c, size, tones[i % 2], rot=rot, seed=i)


# ------------------------------------------------------------------ abandoned objects
def make_skeleton(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_sphere(bm, col, (0, 0.62, 0.11), 0.13, BONE, squash=0.9, sub=1)                  # skull
    part_box(bm, col, (0.0, 0.73, 0.06), (0.12, 0.06, 0.06), srgb(0x2A2420))               # eye sockets band
    for i in range(6):                                                                     # spine
        part_box(bm, col, (0, 0.42 - i * 0.1, 0.05), (0.06, 0.07, 0.06), BONE)
    for i in range(4):                                                                     # ribs
        y = 0.38 - i * 0.08
        for s in (-1, 1):
            add_limb(bm, col, Vector((0, y, 0.06)), Vector((s * 0.2, y - 0.03, 0.03)), 0.022, 0.018, BONE, segs=4)
    part_box(bm, col, (0, -0.2, 0.05), (0.26, 0.12, 0.07), BONE)                          # pelvis
    for s in (-1, 1):
        add_limb(bm, col, Vector((s * 0.1, -0.24, 0.04)), Vector((s * 0.2, -0.62, 0.04)), 0.03, 0.025, BONE, segs=4)  # thigh
        add_limb(bm, col, Vector((s * 0.2, -0.62, 0.04)), Vector((s * 0.15, -0.98, 0.04)), 0.025, 0.02, BONE, segs=4)  # shin
        add_limb(bm, col, Vector((s * 0.2, 0.36, 0.05)), Vector((s * 0.45, 0.12, 0.04)), 0.025, 0.02, BONE, segs=4)    # arm
        add_limb(bm, col, Vector((s * 0.45, 0.12, 0.04)), Vector((s * 0.5, -0.18, 0.04)), 0.02, 0.018, BONE, segs=4)
    return bm_to_obj(bm, 'prop_skeleton', coll)


def make_broken_house(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_box(bm, col, (0, 0, 0.12), (4.0, 3.4, 0.24), ROCKD)
    for i in range(8):  # back wall, full height
        part_box(bm, col, (-1.75 + i * 0.5, 1.6, 1.4), (0.46, 0.18, 2.6), PLANK if i % 2 else PLANK2, seed=i)
    for i in range(6):  # left wall, jagged broken top
        part_box(bm, col, (-1.9, 1.2 - i * 0.55, 0.9 + (i % 3) * 0.35), (0.18, 0.5, 1.6 + (i % 3) * 0.7), PLANK2 if i % 2 else PLANK, seed=i)
    for i in range(3):  # stub of the front wall
        part_box(bm, col, (-1.5 + i * 0.5, -1.6, 0.5), (0.46, 0.18, 0.8 - i * 0.2), PLANK, seed=i)
    for x in (-1.9, 1.9):
        part_box(bm, col, (x, 1.6, 1.5), (0.22, 0.22, 2.9), WOODD)
    part_box(bm, col, (-0.3, 0.8, 2.8), (3.2, 2.0, 0.12), srgb(0x9A4A2C), rot=0.0)        # half roof, sagging
    for i in range(4):  # planks fallen on the floor
        part_box(bm, col, (0.6 + i * 0.2, -0.6 + i * 0.3, 0.3), (2.2, 0.3, 0.08), PLANK2, rot=0.4 + i * 0.5)
    return bm_to_obj(bm, 'prop_broken_house', coll)


def make_cottage(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_box(bm, col, (0, 0, 0.5), (4.6, 3.8, 1.0), ROCKC)                                 # stone lower walls
    part_box(bm, col, (0, 0, 1.75), (4.4, 3.6, 1.5), PLANK2)                               # timber upper
    for x in (-2.2, 0, 2.2):
        part_box(bm, col, (x, -1.82, 1.75), (0.18, 0.08, 1.5), WOODD)
    part_box(bm, col, (0.8, -1.86, 0.9), (0.9, 0.06, 1.7), srgb(0x4A3222))                 # door, ajar
    part_box(bm, col, (-1.2, -1.86, 1.8), (0.8, 0.06, 0.6), srgb(0x2A2620))                # dark window
    part_box(bm, col, (-1.2, -1.9, 1.8), (0.95, 0.05, 0.1), PLANK, rot=0.0)                # boarded up
    part_box(bm, col, (-1.2, -1.9, 1.8), (0.1, 0.05, 0.75), PLANK)
    # gable roof with a hole: two slanted planes, the right one broken short
    for s, length in ((-1, 2.6), (1, 1.6)):
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        bmesh.ops.scale(tmp, vec=Vector((5.0, length, 0.14)), verts=tmp.verts)
        bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-s * 0.62, 3, 'X'))
        bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector((0, s * length * 0.4, 3.0 + (2.6 - length) * 0.25)))
        c2 = tmp.loops.layers.float_color.new('Col')
        shade_faces(tmp, c2, srgb(0xA9472C), lo=0.65, hi=1.05, zmin=2.4, zmax=3.8, var=0.05)
        merge(bm, tmp, col)
    part_box(bm, col, (1.6, 0.9, 3.6), (0.5, 0.5, 1.3), ROCKD)                             # chimney
    for i in range(5):                                                                      # rubble
        rock_lump(bm, col, (2.6 + (i % 2) * 0.5, -0.4 + i * 0.4, 0.12), 0.22, seed=i)
    return bm_to_obj(bm, 'prop_cottage', coll)


def make_collapsed_bridge(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    for s in (-1, 1):  # two halves sloping down into the water
        for i in range(6):
            y = s * (0.6 + i * 0.45)
            part_box(bm, col, (0, y, -0.55 + i * 0.16), (2.2, 0.4, 0.1), PLANK if i % 2 else PLANK2, rot=0.05 * s * i)
        for x in (-1.1, 1.1):
            cyl(bm, col, (x, s * 3.0, -0.8), (x, s * 3.0, 0.5), 0.1, WOODD)
    part_box(bm, col, (0.8, 0.1, -0.35), (1.8, 0.3, 0.1), PLANK2, rot=1.1)                 # floating plank
    return bm_to_obj(bm, 'prop_collapsed_bridge', coll)


def make_fence(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    for i, x in enumerate((-1.8, -0.6, 0.6, 1.8)):
        h = 1.0 if i != 2 else 0.55  # one snapped post
        part_box(bm, col, (x, 0, h / 2), (0.14, 0.14, h), WOODD, rot=0.08 * (i - 1.5))
    part_box(bm, col, (-0.6, 0, 0.78), (2.5, 0.08, 0.12), PLANK)
    part_box(bm, col, (-0.6, 0, 0.42), (2.5, 0.08, 0.12), PLANK2)
    part_box(bm, col, (1.3, 0.25, 0.1), (1.3, 0.08, 0.12), PLANK, rot=0.5)                 # fallen rail
    return bm_to_obj(bm, 'prop_fence', coll)


def wheel(bm, col, center, r, axis_y=False):
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, segments=12, radius1=r, radius2=r, depth=0.1)
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y' if not axis_y else 'X'))
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector(center))
    c2 = tmp.loops.layers.float_color.new('Col')
    shade_faces(tmp, c2, WOODD, lo=0.7, hi=1.0, var=0.03)
    merge(bm, tmp, col)


def make_cart(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_box(bm, col, (0, 0, 0.75), (1.4, 2.2, 0.12), PLANK2)
    for s in (-1, 1):
        part_box(bm, col, (s * 0.7, 0, 1.0), (0.08, 2.2, 0.5), PLANK)
    part_box(bm, col, (0, 1.1, 1.0), (1.4, 0.08, 0.5), PLANK)
    wheel(bm, col, (0.8, -0.3, 0.5), 0.5)
    wheel(bm, col, (-1.2, 0.6, 0.06), 0.5, axis_y=True)                                    # the other wheel lies flat
    part_box(bm, col, (-0.75, -0.3, 0.35), (0.12, 0.12, 0.7), WOODD)                       # prop stick where it fell
    for s in (-1, 1):
        part_box(bm, col, (s * 0.4, -1.8, 0.45), (0.1, 1.6, 0.1), WOODD, rot=0.0)          # handles
    return bm_to_obj(bm, 'prop_cart', coll)


def make_barrel(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_cone(bm, col, (0, 0, 0), 0.34, 0.42, 0.45, PLANK2, segs=12)
    part_cone(bm, col, (0, 0, 0.45), 0.42, 0.34, 0.45, PLANK2, segs=12)
    for z in (0.12, 0.45, 0.78):
        part_cone(bm, col, (0, 0, z), 0.4 + (0.03 if z == 0.45 else 0), 0.4 + (0.03 if z == 0.45 else 0), 0.06, IRON, segs=12)
    return bm_to_obj(bm, 'prop_barrel', coll)


def make_crate(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_box(bm, col, (0, 0, 0.4), (0.8, 0.8, 0.8), PLANK)
    for x in (-0.38, 0.38):
        for y in (-0.38, 0.38):
            part_box(bm, col, (x, y, 0.4), (0.08, 0.08, 0.82), WOODD)
    part_box(bm, col, (0, -0.41, 0.4), (0.82, 0.04, 0.1), WOODD, rot=0.0)
    return bm_to_obj(bm, 'prop_crate', coll)


def make_signboard(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_box(bm, col, (0, 0, 0.8), (0.14, 0.14, 1.6), WOODD, rot=0.1)
    part_box(bm, col, (0.15, -0.08, 1.35), (1.1, 0.07, 0.42), PLANK, rot=0.0)
    part_box(bm, col, (0.15, -0.12, 1.35), (0.7, 0.02, 0.06), srgb(0x3A2A1A))              # carved text line
    part_box(bm, col, (0.5, 0.1, 0.06), (0.6, 0.05, 0.3), PLANK2, rot=0.7)                 # snapped piece on the ground
    return bm_to_obj(bm, 'prop_signboard', coll)


def make_ruin_wall(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(31)
    heights = [3, 2, 3, 1, 2, 1]
    for i, h in enumerate(heights):
        for j in range(h):
            part_box(bm, col, (-1.5 + i * 0.6 + rnd.uniform(-0.03, 0.03), 0, 0.3 + j * 0.6), (0.58, 0.7, 0.58), STONE if (i + j) % 2 else STONE2, seed=i * 7 + j)
    for x, z in ((-1.5, 1.4), (0.3, 0.9), (-0.3, 1.5)):
        part_box(bm, col, (x, -0.36, z), (0.5, 0.04, 0.35), MOSSC)
    rock_lump(bm, col, (1.9, 0.6, 0.15), 0.3, seed=3)
    return bm_to_obj(bm, 'prop_ruin_wall', coll)


def make_well(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    for i in range(10):
        a = i * math.tau / 10
        part_box(bm, col, (math.cos(a) * 0.85, math.sin(a) * 0.85, 0.4), (0.55, 0.32, 0.8), STONE if i % 2 else STONE2, rot=a + math.pi / 2)
    part_cone(bm, col, (0, 0, 0.6), 0.65, 0.65, 0.02, srgb(0x10303A), segs=12)             # dark water
    for s in (-1, 1):
        part_box(bm, col, (s * 0.95, 0, 1.3), (0.14, 0.14, 1.8), WOODD)
    part_box(bm, col, (0, 0, 2.1), (2.1, 0.1, 0.1), WOODD)
    part_cone(bm, col, (0, 0, 2.15), 1.4, 0.05, 0.8, srgb(0x9A4A2C), segs=4, rot=math.pi / 4)  # little roof
    part_cone(bm, col, (0.0, 0.0, 1.3), 0.14, 0.17, 0.25, PLANK2, segs=8)                  # bucket
    return bm_to_obj(bm, 'prop_well', coll)


# ------------------------------------------------------------------ forest obstacles
def make_log(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    cyl(bm, col, (0, -1.8, 0.35), (0, 1.8, 0.35), 0.36, BARK, segs=9)
    for y, a in ((-0.6, 0.8), (0.9, -1.0)):
        add_limb(bm, col, Vector((0, y, 0.5)), Vector((math.cos(a) * 0.7, y + 0.2, 0.9)), 0.08, 0.04, BARK, segs=5)
    for s in (-1, 1):  # pale cut ends
        tmp = bmesh.new()
        bmesh.ops.create_cone(tmp, cap_ends=True, segments=9, radius1=0.34, radius2=0.34, depth=0.02)
        bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
        bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector((0, s * 1.81, 0.35)))
        c2 = tmp.loops.layers.float_color.new('Col')
        shade_faces(tmp, c2, srgb(0xD9B27A), lo=0.9, hi=1.0, var=0.02)
        merge(bm, tmp, col)
    part_box(bm, col, (0.1, -0.3, 0.7), (0.4, 0.8, 0.06), MOSSC)
    return bm_to_obj(bm, 'prop_log', coll)


def make_rock_formation(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    rock_lump(bm, col, (0, 0, 0.9), 1.0, (1.0, 0.9, 1.4), seed=1)
    rock_lump(bm, col, (1.1, 0.4, 0.5), 0.7, (1, 1, 1.0), rgb=ROCKD, seed=2)
    rock_lump(bm, col, (-0.9, 0.6, 0.6), 0.65, (1, 0.9, 1.2), seed=3)
    rock_lump(bm, col, (0.4, -0.9, 0.3), 0.45, (1, 1, 0.8), rgb=ROCKD, seed=4)
    part_box(bm, col, (0, -0.2, 1.95), (0.7, 0.6, 0.06), MOSSC)
    return bm_to_obj(bm, 'prop_rock_formation', coll)


def make_thorn_bush(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(12)
    for i in range(7):  # dark angular clumps
        a = rnd.uniform(0, math.tau)
        facet_cluster(bm, col, (math.cos(a) * 0.4, math.sin(a) * 0.4, 0.45), 0.4, (1, 1, 0.8), rnd, sub=0, zr=(0, 1))
    for i in range(16):  # thorns
        a, e = rnd.uniform(0, math.tau), rnd.uniform(0.1, 1.0)
        d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
        add_limb(bm, col, Vector((0, 0, 0.45)) + d * 0.5, Vector((0, 0, 0.45)) + d * 0.95, 0.03, 0.005, srgb(0x5A3A22), segs=4)
    for i in range(6):  # red berries
        a = rnd.uniform(0, math.tau)
        part_sphere(bm, col, (math.cos(a) * 0.6, math.sin(a) * 0.6, rnd.uniform(0.5, 0.85)), 0.06, srgb(0xD43A3A), sub=1, lo=0.9)
    # this bush stays dark green: recolour the white-shaded foliage
    cl = bm.loops.layers.float_color.get('Col')
    for f in bm.faces:
        for lp in f.loops:
            c = lp[cl]
            if abs(c[0] - c[1]) < 0.01 and abs(c[1] - c[2]) < 0.01:
                lp[cl] = (c[0] * LEAFD[0] * 1.6, c[1] * LEAFD[1] * 1.6, c[2] * LEAFD[2] * 1.6, 1)
    return bm_to_obj(bm, 'prop_thorn_bush', coll)


def make_stump(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_cone(bm, col, (0, 0, 0), 0.45, 0.38, 0.55, BARK, segs=9)
    part_cone(bm, col, (0, 0, 0.55), 0.37, 0.37, 0.02, srgb(0xD9B27A), segs=9)
    for i in range(4):
        a = i * math.tau / 4 + 0.3
        add_limb(bm, col, Vector((0, 0, 0.25)), Vector((math.cos(a) * 0.65, math.sin(a) * 0.65, -0.05)), 0.12, 0.04, BARK, segs=5)
    part_sphere(bm, col, (0.25, 0.1, 0.6), 0.09, srgb(0xE0503A), squash=0.4, sub=1, lo=0.9)  # mushroom cap
    return bm_to_obj(bm, 'prop_stump', coll)


def make_dead_branch(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    add_limb(bm, col, Vector((-1.2, 0, 0.08)), Vector((1.2, 0.3, 0.1)), 0.09, 0.05, srgb(0x6E5038), segs=5)
    for x, a in ((-0.4, 0.9), (0.3, -0.8), (0.8, 0.7)):
        add_limb(bm, col, Vector((x, 0.1, 0.1)), Vector((x + 0.5, 0.1 + math.sin(a) * 0.7, 0.15)), 0.05, 0.02, srgb(0x6E5038), segs=4)
    return bm_to_obj(bm, 'prop_dead_branch', coll)


def make_cave(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    rock_lump(bm, col, (0, 0.6, 1.0), 2.2, (1.3, 1.0, 0.85), seed=7)
    rock_lump(bm, col, (-2.2, -0.4, 0.6), 1.0, (1, 1, 1.0), rgb=ROCKD, seed=8)
    rock_lump(bm, col, (2.1, -0.3, 0.7), 1.1, (1, 1, 1.1), rgb=ROCKD, seed=9)
    # dark mouth facing -Y (towards the camera side)
    part_sphere(bm, col, (0, -1.15, 0.8), 1.0, srgb(0x15110E), squash=1.0, sub=2, lo=1.0)
    part_box(bm, col, (0, -1.2, 2.05), (2.6, 0.5, 0.2), MOSSC)
    return bm_to_obj(bm, 'prop_cave', coll)


def make_roots(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(5)
    for i in range(6):
        a = i * math.tau / 6 + rnd.uniform(-0.2, 0.2)
        mid = Vector((math.cos(a) * 0.6, math.sin(a) * 0.6, 0.55))
        add_limb(bm, col, Vector((0, 0, 0.1)), mid, 0.14, 0.09, BARK, segs=5)
        add_limb(bm, col, mid, Vector((math.cos(a) * 1.3, math.sin(a) * 1.3, -0.05)), 0.09, 0.03, BARK, segs=5)
    return bm_to_obj(bm, 'prop_roots', coll)


# ------------------------------------------------------------------ fantasy details
def make_statue(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_box(bm, col, (0, 0, 0.35), (1.4, 1.4, 0.7), STONE2)
    part_box(bm, col, (0, 0, 0.8), (1.1, 1.1, 0.2), STONE)
    part_cone(bm, col, (0, 0, 0.9), 0.55, 0.28, 1.8, STONE, segs=8)                        # robed figure
    part_sphere(bm, col, (0, 0, 3.0), 0.32, STONE, sub=1)                                   # head
    part_box(bm, col, (0.0, -0.3, 2.3), (0.9, 0.25, 0.25), STONE2, rot=0.0)                # folded arms
    part_cone(bm, col, (0, 0, 3.25), 0.36, 0.2, 0.3, STONE2, segs=8)                       # hood
    for x, z in ((0.35, 1.2), (-0.3, 1.9), (0.0, 0.85)):
        part_box(bm, col, (x, -0.4, z), (0.4, 0.06, 0.3), MOSSC)
    return bm_to_obj(bm, 'prop_statue', coll)


def make_pillar(coll, broken=False):
    bm = bmesh.new()
    col = color_layer(bm)
    part_box(bm, col, (0, 0, 0.2), (0.9, 0.9, 0.4), STONE2)
    h = 1.6 if broken else 3.4
    part_cone(bm, col, (0, 0, 0.4), 0.32, 0.29, h, STONE, segs=10)
    if not broken:
        part_box(bm, col, (0, 0, 3.95), (0.95, 0.95, 0.3), STONE2)
    else:
        rock_lump(bm, col, (0.9, 0.5, 0.25), 0.32, (1, 1, 0.8), rgb=STONE, seed=2)
        part_cone(bm, col, (1.0, -0.6, 0.0), 0.3, 0.3, 1.4, STONE, segs=10)  # toppled drum (upright stub)
    part_box(bm, col, (0, -0.31, 1.0), (0.4, 0.04, 0.6), MOSSC)
    return bm_to_obj(bm, 'prop_pillar_broken' if broken else 'prop_pillar', coll)


def make_chest(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_box(bm, col, (0, 0, 0.3), (1.0, 0.65, 0.6), PLANK2)
    for x in (-0.42, 0.42):
        part_box(bm, col, (x, 0, 0.31), (0.08, 0.68, 0.62), GOLD)
    part_box(bm, col, (0, 0.05, 0.62), (0.9, 0.55, 0.06), srgb(0xFFD54A), lo=1.0)          # glint of gold inside
    tmp = bmesh.new()  # lid, propped open
    bmesh.ops.create_cube(tmp, size=1.0)
    bmesh.ops.scale(tmp, vec=Vector((1.02, 0.66, 0.16)), verts=tmp.verts)
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector((0, 0.33, 0)))
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-1.1, 3, 'X'))
    bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector((0, 0.32, 0.62)))
    c2 = tmp.loops.layers.float_color.new('Col')
    shade_faces(tmp, c2, PLANK, lo=0.7, hi=1.05, var=0.03)
    merge(bm, tmp, col)
    part_box(bm, col, (0, -0.34, 0.45), (0.14, 0.04, 0.16), GOLD)                          # lock
    return bm_to_obj(bm, 'prop_chest', coll)


def make_lantern_post(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    part_box(bm, col, (0, 0, 1.2), (0.14, 0.14, 2.4), WOODD, rot=0.05)
    part_box(bm, col, (0.35, 0, 2.3), (0.75, 0.1, 0.1), WOODD)
    cyl(bm, col, (0.66, 0, 2.25), (0.66, 0, 2.05), 0.015, IRON, segs=4)
    part_box(bm, col, (0.66, 0, 1.88), (0.26, 0.26, 0.34), GLOWY, lo=1.0)                  # glowing glass
    part_cone(bm, col, (0.66, 0, 2.05), 0.2, 0.03, 0.18, IRON, segs=4, rot=math.pi / 4)
    part_box(bm, col, (0.66, 0, 1.7), (0.3, 0.3, 0.05), IRON)
    return bm_to_obj(bm, 'prop_lantern_post', coll)


def make_crystal(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    rnd = random.Random(77)
    for i, (h, r, tone) in enumerate(((1.4, 0.22, CRYS1), (1.0, 0.16, CRYS2), (0.8, 0.14, CRYS1), (0.6, 0.12, CRYS2), (0.9, 0.15, CRYS1))):
        a = i * 1.3
        base = Vector((math.cos(a) * 0.25 * (i > 0), math.sin(a) * 0.25 * (i > 0), 0))
        tilt = Vector((math.cos(a) * 0.35 * (i > 0), math.sin(a) * 0.35 * (i > 0), 1)).normalized()
        tmp = bmesh.new()
        bmesh.ops.create_cone(tmp, cap_ends=True, segments=6, radius1=r, radius2=r, depth=h * 0.7)
        bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector((0, 0, h * 0.35)))
        top = bmesh.new()
        bmesh.ops.create_cone(top, cap_ends=True, segments=6, radius1=r, radius2=0.0, depth=h * 0.3)
        bmesh.ops.translate(top, verts=top.verts, vec=Vector((0, 0, h * 0.85)))
        for b in (tmp, top):
            q = tilt.to_track_quat('Z', 'Y').to_matrix()
            bmesh.ops.rotate(b, verts=b.verts, cent=(0, 0, 0), matrix=q)
            bmesh.ops.translate(b, verts=b.verts, vec=base)
            c2 = b.loops.layers.float_color.new('Col')
            shade_faces(b, c2, tone, lo=0.85, hi=1.15, var=0.06, seed=i)
            merge(bm, b, col)
    rock_lump(bm, col, (0, 0, 0.05), 0.35, (1.2, 1.2, 0.4), seed=5)
    return bm_to_obj(bm, 'prop_crystal', coll)


def make_tent(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    for s in (-1, 1):  # two cloth planes forming an A-frame
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        bmesh.ops.scale(tmp, vec=Vector((1.7, 2.6, 0.05)), verts=tmp.verts)
        bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(s * 0.95, 3, 'Y'))
        bmesh.ops.translate(tmp, verts=tmp.verts, vec=Vector((s * 0.68, 0, 0.7)))
        c2 = tmp.loops.layers.float_color.new('Col')
        shade_faces(tmp, c2, CLOTH, lo=0.7, hi=1.05, var=0.04)
        merge(bm, tmp, col)
    part_box(bm, col, (0, 0, 1.4), (0.1, 2.8, 0.1), WOODD)
    for y in (-1.3, 1.3):
        part_box(bm, col, (0, y, 0.7), (0.1, 0.1, 1.4), WOODD)
    part_box(bm, col, (0.5, -1.4, 0.5), (0.9, 0.05, 0.9), srgb(0xB23A2E), rot=0.5)         # torn red flap
    return bm_to_obj(bm, 'prop_tent', coll)


def make_campfire(coll):
    bm = bmesh.new()
    col = color_layer(bm)
    for i in range(8):
        a = i * math.tau / 8
        rock_lump(bm, col, (math.cos(a) * 0.55, math.sin(a) * 0.55, 0.08), 0.16, seed=i)
    for a in (0.3, 1.9, 3.5):
        add_limb(bm, col, Vector((math.cos(a) * 0.4, math.sin(a) * 0.4, 0.05)), Vector((0, 0, 0.35)), 0.06, 0.04, srgb(0x3A2A1E), segs=5)
    part_cone(bm, col, (0, 0, 0.1), 0.25, 0.02, 0.6, FIRE1, segs=6, lo=1.0)
    part_cone(bm, col, (0.05, 0.03, 0.1), 0.14, 0.01, 0.45, FIRE2, segs=6, lo=1.0)
    return bm_to_obj(bm, 'prop_campfire', coll)


def build_world_props(coll):
    return [make_skeleton(coll), make_broken_house(coll), make_cottage(coll), make_collapsed_bridge(coll), make_fence(coll),
            make_cart(coll), make_barrel(coll), make_crate(coll), make_signboard(coll), make_ruin_wall(coll), make_well(coll),
            make_log(coll), make_rock_formation(coll), make_thorn_bush(coll), make_stump(coll), make_dead_branch(coll),
            make_cave(coll), make_roots(coll), make_statue(coll), make_pillar(coll), make_pillar(coll, broken=True),
            make_chest(coll), make_lantern_post(coll), make_crystal(coll), make_tent(coll), make_campfire(coll)]
