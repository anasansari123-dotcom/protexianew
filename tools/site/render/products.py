# Photo-real product scenes, rendered with Blender Cycles.
# usage: blender -b -P tools/site/render/products.py -- <assets dir> <out dir> [--samples 96] [--scale 100] name...
# <assets dir> holds the CC0 files from polyhaven.com and the labels (see README, "Product scenes").
# Every scene is 1672 x 941 with the product on the right and free space on the left for the page title.
# Units are metres, taken from the product specs in js/data.js.
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
def opt(name, default):
    if name in argv:
        i = argv.index(name); v = argv[i + 1]; del argv[i:i + 2]; return float(v)
    return default
SAMPLES, SCALE = int(opt("--samples", 96)), int(opt("--scale", 100))
TEX, OUT, NAMES = argv[0], argv[1], argv[2:]
tex = lambda n: os.path.join(TEX, n)
random.seed(4)


# ---------------------------------------------------------------- materials
def material(name, color=(0.02, 0.02, 0.022), rough=0.6, metal=0.0, bump=None, coat=0.0, spec=0.5, vary=0.0, sheen=0.0):
    """bump: (kind, scale, strength, distance) with kind noise | weave | grain"""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Specular IOR Level"].default_value = spec
    b.inputs["Sheen Weight"].default_value = sheen
    co = nt.nodes.new("ShaderNodeTexCoord")
    if vary:  # dust and wear: uneven colour and gloss
        n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 7; n.inputs["Detail"].default_value = 9; n.inputs["Roughness"].default_value = 0.65
        nt.links.new(co.outputs["Object"], n.inputs["Vector"])
        r = nt.nodes.new("ShaderNodeMapRange"); r.inputs["From Min"].default_value = 0.35; r.inputs["From Max"].default_value = 0.7
        r.inputs["To Min"].default_value = rough - vary * 0.5; r.inputs["To Max"].default_value = min(1, rough + vary * 0.5)
        nt.links.new(n.outputs["Fac"], r.inputs["Value"]); nt.links.new(r.outputs["Result"], b.inputs["Roughness"])
        mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
        mix.inputs["A"].default_value = (*color, 1)
        mix.inputs["B"].default_value = (*[min(1, c * (1 + vary * 1.6) + 0.018 * vary * 4) for c in color], 1)
        rr = nt.nodes.new("ShaderNodeMapRange"); rr.inputs["From Min"].default_value = 0.42; rr.inputs["From Max"].default_value = 0.72
        nt.links.new(n.outputs["Fac"], rr.inputs["Value"]); nt.links.new(rr.outputs["Result"], mix.inputs["Factor"])
        nt.links.new(mix.outputs["Result"], b.inputs["Base Color"])
    if bump:
        kind, scale, strength, dist = bump
        bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = strength; bp.inputs["Distance"].default_value = dist
        if kind == "weave":
            mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (scale,) * 3
            nt.links.new(co.outputs["Object"], mp.inputs["Vector"])
            w = []
            for axis in ("X", "Z"):
                wv = nt.nodes.new("ShaderNodeTexWave"); wv.bands_direction = axis; wv.inputs["Scale"].default_value = 1
                wv.inputs["Distortion"].default_value = 0.6; wv.inputs["Detail"].default_value = 1
                nt.links.new(mp.outputs["Vector"], wv.inputs["Vector"]); w.append(wv)
            mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MAXIMUM"
            nt.links.new(w[0].outputs["Fac"], mul.inputs[0]); nt.links.new(w[1].outputs["Fac"], mul.inputs[1])
            nt.links.new(mul.outputs["Value"], bp.inputs["Height"])
        else:
            n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 6 if kind == "noise" else 2
            nt.links.new(co.outputs["Object"], n.inputs["Vector"]); nt.links.new(n.outputs["Fac"], bp.inputs["Height"])
        nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m


def image_material(name, path, alpha=False, rough=0.55, tint=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(path)
    if tint:
        b.inputs["Base Color"].default_value = (*tint, 1)
    else:
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if alpha: nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
    b.inputs["Roughness"].default_value = rough
    return m


def glass(name="glass", color=(0.010, 0.020, 0.020)):  # thick ballistic glass: dark, with sharp reflections
    return material(name, color, 0.04, 0, None, 1.0, 0.8)


# ---------------------------------------------------------------- meshes
def obj(name, verts, faces, mat, smooth=True, uvs=None):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    if uvs:
        l = me.uv_layers.new()
        for p in me.polygons:
            for li in p.loop_indices: l.data[li].uv = uvs[me.loops[li].vertex_index]
    if smooth: me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    if mat: me.materials.append(mat)
    return o


class Panel:
    """Plate or shield: symmetric outline (half width at height t = 0..1), rounded edge, curved face. The front faces -Y, z = 0 is the bottom."""
    def __init__(s, half, h, thick, edge, curve_x=0.0, curve_z=0.0, relief=None):
        s.half, s.h, s.t, s.edge, s.cx, s.cz, s.relief = half, h, thick, edge, curve_x, curve_z, relief

    def mid(s, x, z):  # y of the middle surface
        return s.cx * x * x + s.cz * (z - s.h / 2) ** 2

    def front(s, x, z, lift=0.0):
        return Vector((x, s.mid(x, z) - s.t / 2 - lift, z))

    def dist(s, x, z):
        t = z / s.h; w = s.half(t)
        e = 0.004; slope = (s.half(min(1, t + e)) - s.half(max(0, t - e))) / (2 * e * s.h)
        return min((w - abs(x)) / math.sqrt(1 + min(slope * slope, 50)), z, s.h - z)

    def build(s, mat, nu=150, nv=190):
        V, F = [], []
        us = [math.sin(math.pi / 2 * (2 * i / nu - 1)) for i in range(nu + 1)]
        vs = [(1 - math.cos(math.pi * j / nv)) / 2 for j in range(nv + 1)]
        for side in (-1, 1):
            for v in vs:
                z = v * s.h
                for u in us:
                    x = u * s.half(v); d = max(0.0, s.dist(x, z)); R = min(s.edge, s.t / 2)
                    inset = 0 if d >= R else R - math.sqrt(max(0, R * R - (R - d) ** 2))
                    y = s.t / 2 - inset
                    if side < 0 and s.relief: y += s.relief(x, z, d)
                    V.append((x, s.mid(x, z) + side * y, z))
        n = nu + 1; off = n * (nv + 1)
        for j in range(nv):
            for i in range(nu):
                a = j * n + i; q = (a, a + 1, a + n + 1, a + n)
                F.append(q); F.append(tuple(off + k for k in reversed(q)))
        for j in range(nv):
            for i, fl in ((0, 0), (nu, 1)):
                a = j * n + i; q = (a, a + n, off + a + n, off + a)
                F.append(q if not fl else tuple(reversed(q)))
        for i in range(nu):
            for j, fl in ((0, 1), (nv, 0)):
                a = j * n + i; q = (a, a + 1, off + a + 1, off + a)
                F.append(q if not fl else tuple(reversed(q)))
        o = obj("panel", V, F, mat)
        m = o.modifiers.new("w", "WELD"); m.merge_threshold = 1e-5
        return o

    def decal(s, x0, z0, w, h, mat, lift=0.0004, n=24):
        V, F, U = [], [], []
        for j in range(n + 1):
            for i in range(n + 1):
                V.append(s.front(x0 + w * (i / n - 0.5), z0 + h * (j / n - 0.5), lift)); U.append((i / n, j / n))
        for j in range(n):
            for i in range(n):
                a = j * (n + 1) + i; F.append((a, a + 1, a + n + 2, a + n + 1))
        return obj("decal", V, F, mat, True, U)

    def outline(s, inset, n=600):  # points along the outline, moved inwards
        P = []
        vs = [(1 - math.cos(math.pi * j / n)) / 2 for j in range(n + 1)]
        L = [Vector((s.half(v), v * s.h)) for v in vs]; L = L + [Vector((-p.x, p.y)) for p in reversed(L)]
        out = []
        for i, p in enumerate(L):
            q = L[i - 1]; r = L[(i + 1) % len(L)]; t = (r - q)
            if t.length < 1e-9: continue
            t.normalize(); nn = Vector((-t.y, t.x)); out.append(p + nn * inset)
        return out


def resample(pts, step):
    out, carry = [pts[0]], 0.0
    for a, b in zip(pts, pts[1:] + pts[:1]):
        d = (b - a).length
        while carry + d >= step:
            k = (step - carry) / d; a = a.lerp(b, k); out.append(a); d = (b - a).length; carry = 0
        carry += d
    return out


def tube(points, radius, mat, closed=False, flat=None, name="tube"):
    cu = bpy.data.curves.new(name, "CURVE"); cu.dimensions = "3D"
    sp = cu.splines.new("NURBS" if flat is None and not closed else "POLY"); sp.points.add(len(points) - 1)
    for p, q in zip(sp.points, points): p.co = (*q, 1)
    if sp.type == "NURBS": sp.order_u = 4; sp.use_endpoint_u = True
    sp.use_cyclic_u = closed
    cu.bevel_depth = radius; cu.bevel_resolution = 4; cu.resolution_u = 8
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o); cu.materials.append(mat)
    for s in cu.splines: s.use_smooth = True
    return o


def stitches(panel, inset, mat, length=0.0032, gap=0.0018, r=0.00045):
    pts = resample(panel.outline(inset), length + gap); V, F = [], []
    for i in range(0, len(pts)):
        p = pts[i]; q = pts[(i + 1) % len(pts)]; d = q - p
        if d.length < 1e-6: continue
        d.normalize(); q = p + d * length
        a, b = panel.front(p.x, p.y, 0.0002), panel.front(q.x, q.y, 0.0002)
        capsule(V, F, a, b, r)
    return obj("stitch", V, F, mat)


def capsule(V, F, a, b, r, seg=6):
    ax = (b - a).normalized(); up = Vector((0, -1, 0)); s = ax.cross(up).normalized(); up = s.cross(ax)
    o = len(V); L = (b - a).length
    rings = ((0, 0.2), (0.15, 0.8), (0.5, 1), (0.85, 0.8), (1, 0.2))
    for t, k in rings:
        for i in range(seg):
            an = 2 * math.pi * i / seg; V.append(a + ax * L * t + (s * math.cos(an) + up * math.sin(an)) * r * k)
    for j in range(len(rings) - 1):
        for i in range(seg):
            k = (i + 1) % seg; F.append((o + j * seg + i, o + j * seg + k, o + (j + 1) * seg + k, o + (j + 1) * seg + i))


def rbox(size, loc, mat, bevel=0.004, rot=(0, 0, 0), seg=4):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); o = bpy.context.object
    o.scale = size; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = seg
    o.data.materials.append(mat); bpy.ops.object.shade_smooth(); return o


def cyl(r, depth, loc, mat, rot=(math.pi / 2, 0, 0), bevel=0.001, verts=48):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts); o = bpy.context.object
    b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 3; b.limit_method = "ANGLE"
    o.data.materials.append(mat); bpy.ops.object.shade_smooth_by_angle(angle=0.6); return o


def bolt(p, r, steel, dark):  # button-head hex socket screw with washer, facing -Y
    a = cyl(r * 1.45, 0.0015, p + Vector((0, -0.0007, 0)), steel, bevel=0.0004)
    b = cyl(r, r * 0.75, p + Vector((0, -r * 0.42, 0)), steel, bevel=r * 0.35)
    c = cyl(r * 0.48, 0.0006, p + Vector((0, -r * 0.80, 0)), dark, bevel=0.0001, verts=6)
    return [a, b, c]


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    e = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(e)
    for o in objs: o.parent = e
    return e


def rounded(w_top, w_full, shoulder, h, r_top, r_bot):
    """half-width profile: straight sides, optional shooter's cut at the top, rounded corners"""
    def raw(z):
        if shoulder and z > h - shoulder:
            return w_full + (w_top - w_full) * (z - (h - shoulder)) / shoulder
        return w_full
    def half(t):
        z = max(0.0, min(h, t * h)); w = raw(z)
        if shoulder:  # soften the two shoulder angles
            k = 0.022; w = sum(raw(max(0, min(h, z + k * d))) for d in (-1, -.6, -.3, 0, .3, .6, 1)) / 7
        if z < r_bot: w -= r_bot - math.sqrt(max(0, r_bot ** 2 - (r_bot - z) ** 2))
        if z > h - r_top: q = z - (h - r_top); w -= r_top - math.sqrt(max(0, r_top ** 2 - q * q))
        return max(w, 0.0005)
    return half


# ---------------------------------------------------------------- products (each returns a list of root objects)
def common():
    return dict(steel=material("steel", (0.55, 0.55, 0.54), 0.32, 1.0, vary=0.2), dark=material("darkmetal", (0.02, 0.02, 0.02), 0.45, 0.6),
                rubber=material("rubber", (0.012, 0.012, 0.012), 0.55, 0, ("noise", 420, 0.15, 0.0004)),
                thread=material("thread", (0.05, 0.05, 0.05), 0.7))


def plate(label, body, c, thread, thick, soft=False, relief=None, lw=0.118, size=(0.125, 0.305)):
    w, h = size
    p = Panel(rounded(0.074, w, 0.085, h, 0.012, 0.02), h, thick, thick * 0.48, 1.55, 0.25, relief)
    o = [p.build(body)]
    if thread: o.append(stitches(p, 0.0085, thread))
    if label: o.append(p.decal(0, 0.128, lw, lw * 0.7, image_material("label", tex(label), rough=0.5), 0.0016 if relief else 0.0007))
    return p, o


def scene_p100():
    c = common(); body = material("cordura", (0.014, 0.0145, 0.016), 0.72, 0, ("weave", 330, 0.55, 0.0006), vary=0.25, sheen=0.25)
    _, a = plate("label-p100.png", body, c, material("t", (0.035, 0.035, 0.035), 0.6), 0.025)
    a = join(a, "a"); a.rotation_euler = (math.radians(-11), 0, math.radians(-20)); a.location = (-0.03, 0, 0.002)
    _, b = plate(None, body, c, material("t2", (0.035, 0.035, 0.035), 0.6), 0.025)
    b = join(b, "b"); b.rotation_euler = (math.radians(-14), 0, math.radians(24)); b.location = (0.17, 0.13, 0.002)
    return dict(target=0.155, height=0.31, width=0.45)


def scene_p200():
    c = common(); body = material("cordura", (0.014, 0.0145, 0.016), 0.72, 0, ("weave", 330, 0.55, 0.0006), vary=0.25, sheen=0.25)
    _, a = plate("label-p200.png", body, c, material("t", (0.035, 0.035, 0.035), 0.6), 0.022)
    a = join(a, "a"); a.rotation_euler = (math.radians(-11), 0, math.radians(-20)); a.location = (-0.05, 0, 0.002)
    # the bare boron carbide strike face, without its cover
    cer = material("b4c", (0.045, 0.047, 0.052), 0.30, 0.25, ("noise", 60, 0.05, 0.0006), 0.15, vary=0.05)
    p, b = plate(None, cer, c, None, 0.011)
    back = Panel(p.half, p.h, 0.011, 0.002, 1.55, 0.25); bo = back.build(material("pe", (0.62, 0.60, 0.54), 0.5, 0, ("noise", 300, 0.2, 0.0003))); bo.location.y = 0.0112
    b = join(b + [bo], "b"); b.rotation_euler = (math.radians(-14), 0, math.radians(26)); b.location = (0.17, 0.12, 0.002)
    return dict(target=0.155, height=0.31, width=0.45)


def quilt(x, z, d):  # diamond quilting: pillows between stitch lines, flat hem at the edge
    k = math.pi / 0.040; a, b = (x + z) * k, (x - z) * k
    v = (abs(math.sin(a)) * abs(math.sin(b))) ** 0.42 * 0.0030
    flat = max(0, min(1, max(abs(x) - 0.080, abs(z - 0.128) - 0.057) / 0.008))  # the label is sewn on a flat patch
    return v * flat * max(0, min(1, (d - 0.012) / 0.012)) + 0.0008 * math.sin(x * 23 + z * 9)


def scene_p300():
    c = common()
    def one(col, label):
        n = material("nylon", col, 0.46, 0, ("weave", 520, 0.35, 0.0003), 0.08, vary=0.12)
        _, o = plate(label, n, c, material("t", tuple(min(1, v * 1.6 + 0.03) for v in col), 0.6), 0.009, relief=quilt, lw=0.15, size=(0.18, 0.42))
        return join(o, "soft")
    a = one((0.52, 0.53, 0.54), "label-p300.png"); a.rotation_euler = (math.radians(-13), 0, math.radians(-18)); a.location = (-0.05, 0, 0.001)
    b = one((0.018, 0.02, 0.024), None); b.rotation_euler = (math.radians(-17), 0, math.radians(22)); b.location = (0.21, 0.16, 0.001)
    return dict(target=0.21, height=0.42, width=0.6)


def scene_p400():
    c = common(); W, H = 1.2, 0.8
    od = material("od", (0.075, 0.082, 0.045), 0.58, 0, ("noise", 260, 0.25, 0.0008), vary=0.35)
    al = [material("alumina%d" % i, tuple(v * k for v in (0.66, 0.645, 0.60)), 0.34, 0, ("noise", 45, 0.05, 0.001), 0.2, vary=0.12) for i, k in enumerate((1, 0.93, 1.05))]
    o = [rbox((W, 0.012, H), (0, 0.012, H / 2), od, 0.003), rbox((W - 0.1, 0.008, H - 0.1), (0, 0.003, H / 2), material("bond", (0.03, 0.03, 0.03), 0.8), 0.001)]
    for x, z, w, h in ((0, 0.03, W, 0.06), (0, H - 0.03, W, 0.06), (-W / 2 + 0.03, H / 2, 0.06, H), (W / 2 - 0.03, H / 2, 0.06, H)):
        o.append(rbox((w, 0.030, h), (x, -0.004 if w > h else -0.0045, z), od, 0.004))
    R, g = 0.036, 0.0022; dx = math.sqrt(3) * R + g; dz = 1.5 * R + g; iw, ih = W - 0.13, H - 0.13
    rows = int((ih - 2 * R) / dz) + 1; z0 = H / 2 - (rows - 1) * dz / 2
    for j in range(rows):
        n = int((iw - 2 * R) / dx) + (0 if j % 2 else 1)
        for i in range(n):
            x = (i - (n - 1) / 2) * dx
            bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=R, depth=0.012, location=(x, -0.006 + random.uniform(-0.0004, 0.0004), z0 + j * dz), rotation=(math.pi / 2, 0, 0)); t = bpy.context.object
            t.rotation_euler = (math.pi / 2, 0, 0); b = t.modifiers.new("b", "BEVEL"); b.width = 0.0022; b.segments = 3
            t.data.materials.append(random.choice(al)); bpy.ops.object.shade_smooth_by_angle(angle=0.9); o.append(t)
    for x in (-W / 2 + 0.03, -W / 4 + 0.015, 0, W / 4 - 0.015, W / 2 - 0.03):
        for z in (0.03, H - 0.03): o += bolt(Vector((x, -0.0195, z)), 0.0095, c["steel"], c["dark"])
    for z in (H * 0.33, H * 0.67):
        for x in (-W / 2 + 0.03, W / 2 - 0.03): o += bolt(Vector((x, -0.0200, z)), 0.0095, c["steel"], c["dark"])
    a = join(o, "a"); a.rotation_euler = (math.radians(-9), 0, math.radians(-24)); a.location = (0, 0, 0.002)
    return dict(target=0.40, height=0.8, width=1.15)


def viewport(p, x, z, w, h, c, o):
    fr = material("frame", (0.02, 0.02, 0.021), 0.42, 0.7, ("noise", 300, 0.1, 0.0004), vary=0.2)
    y = max(p.front(x + s * w / 2, z).y for s in (-1, 1)); f = p.front(x, z).y
    d = 0.020
    base = f - d / 2 + 0.006
    m = 0.024
    for bx, bz, bw, bh in ((x, z + h / 2 + m / 2, w + 2 * m, m), (x, z - h / 2 - m / 2, w + 2 * m, m), (x - w / 2 - m / 2, z, m, h + 2 * m), (x + w / 2 + m / 2, z, m, h + 2 * m)):
        o.append(rbox((bw, d + (y - f) + 0.006, bh), (bx, base + (y - f) / 2, bz), fr, 0.003))
    o.append(rbox((w + 0.004, 0.010, h + 0.004), (x, base + 0.002, z), glass(), 0.002))
    top = base - (d + (y - f) + 0.006) / 2 + (y - f) / 2
    for sx in (-1, 0, 1):
        for sz in (-1, 1): o += bolt(Vector((x + sx * (w / 2 + m / 2), top, z + sz * (h / 2 + m / 2))), 0.0042, c["steel"], c["dark"])


def shield(w, h, thick, col, curve, view, c, corner=0.07, trim=0.0085, rows=()):
    p = Panel(rounded(w / 2, w / 2, 0, h, corner, corner), h, thick, 0.004, curve, 0.0)
    body = material("polyurea", col, 0.62, 0, ("noise", 330, 0.55, 0.0011), vary=0.28)
    o = [p.build(body, 120, 160)]
    pts = resample([Vector((q.x, q.y)) for q in p.outline(0.002)], 0.012)
    o.append(tube([Vector((q.x, p.mid(q.x, q.y), q.y)) for q in pts], max(trim, thick * 0.62), c["rubber"], True))
    for v in view: viewport(p, *v, c, o)
    for x, z in rows: o += bolt(p.front(x, z), 0.0065, c["steel"], c["dark"])
    return p, o


def word(p, z, w, o, tint=(0.62, 0.62, 0.60)):
    o.append(p.decal(0, z, w, w * 220 / 1200, image_material("word", tex("word.png"), True, 0.7, tint), 0.0009))


def torch(p, x, z, c, o):  # LED light on the front, top corner
    f = p.front(x, z); al = material("anod", (0.015, 0.015, 0.016), 0.35, 0.8)
    o.append(rbox((0.05, 0.02, 0.035), f + Vector((0, -0.008, 0)), al, 0.004))
    o.append(cyl(0.021, 0.055, f + Vector((0, -0.04, 0)), al, bevel=0.003))
    lens = material("lens", (0.75, 0.78, 0.8), 0.08, 0.6, coat=1.0); o.append(cyl(0.017, 0.002, f + Vector((0, -0.0685, 0)), lens, bevel=0.0005))


def scene_s100():
    c = common(); p, o = shield(0.5, 0.9, 0.012, (0.016, 0.0165, 0.018), 0.85, [(0, 0.70, 0.25, 0.08)], c, rows=[(-0.07, 0.47), (0.07, 0.47), (-0.07, 0.33), (0.07, 0.33)])
    torch(p, 0.17, 0.82, c, o); word(p, 0.20, 0.26, o)
    a = join(o, "a"); a.rotation_euler = (math.radians(-8), 0, math.radians(-26)); a.location = (0, 0, 0.008)
    return dict(target=0.45, height=0.9, width=0.6)


def scene_s200():
    c = common(); p, o = shield(0.55, 1.0, 0.030, (0.052, 0.058, 0.036), 0.45, [(0, 0.79, 0.30, 0.10)], c, 0.06, 0.012,
                               rows=[(sx * 0.215, z) for sx in (-1, 1) for z in (0.12, 0.36, 0.60)] + [(sx * 0.075, 0.42) for sx in (-1, 1)] + [(sx * 0.075, 0.56) for sx in (-1, 1)])
    word(p, 0.24, 0.27, o)
    a = join(o, "a"); a.rotation_euler = (math.radians(-8), 0, math.radians(28)); a.location = (0, 0, 0.016)
    return dict(target=0.5, height=1.0, width=0.65)


def scene_s300():
    c = common(); col = (0.05, 0.055, 0.035)
    p, o = shield(0.8, 1.35, 0.028, col, 0.0, [(-0.19, 1.10, 0.28, 0.09), (0.19, 1.10, 0.28, 0.09)], c, 0.05, 0.010,
                  rows=[(sx * 0.35, z) for sx in (-1, 1) for z in (0.12, 0.38, 0.64, 0.90)] + [(0, 0.12), (0, 0.90)])
    word(p, 0.42, 0.40, o)
    fr = material("fr", (0.02, 0.02, 0.02), 0.45, 0.6, vary=0.2)
    o.append(rbox((0.15, 0.012, 0.15), (0.17, -0.019, 0.74), fr, 0.006)); o.append(rbox((0.012, 0.02, 0.05), (0.225, -0.028, 0.74), c["steel"], 0.004))  # firing port cover and latch
    for z in (0.79, 0.69): o.append(rbox((0.03, 0.012, 0.02), (0.098, -0.026, z), c["steel"], 0.003))
    # rear frame, struts, axle and solid wheels
    for sx in (-1, 1):
        o.append(rbox((0.035, 0.035, 1.15), (sx * 0.33, 0.035, 0.66), fr, 0.004))
        o.append(tube([Vector((sx * 0.33, 0.05, 0.95)), Vector((sx * 0.33, 0.24, 0.52)), Vector((sx * 0.33, 0.42, 0.07))], 0.013, fr))
        o.append(tube([Vector((sx * 0.33, 0.05, 0.07)), Vector((sx * 0.33, 0.24, 0.07)), Vector((sx * 0.33, 0.42, 0.07))], 0.013, fr))
        for y in (0.09,):
            x = sx * 0.455; axis = (0, math.pi / 2, 0)
            bpy.ops.mesh.primitive_torus_add(major_radius=0.098, minor_radius=0.030, major_segments=96, minor_segments=24, location=(x, y, 0.065), rotation=axis); t = bpy.context.object
            t.scale = (1, 1, 1.0); t.data.materials.append(c["rubber"]); bpy.ops.object.shade_smooth(); o.append(t)
            o.append(cyl(0.080, 0.036, (x, y, 0.065), fr, axis, 0.006)); o.append(cyl(0.022, 0.060, (x, y, 0.065), c["steel"], axis, 0.004))
            for k in range(5):
                an = 2 * math.pi * k / 5; o.append(cyl(0.006, 0.044, (x, y + 0.05 * math.cos(an), 0.065 + 0.05 * math.sin(an)), c["steel"], axis, 0.002))
    o.append(cyl(0.012, 0.92, (0, 0.09, 0.065), c["steel"], (0, math.pi / 2, 0), 0.001))
    a = join(o, "a"); a.rotation_euler = (math.radians(-4), 0, math.radians(27)); a.location = (0, 0, 0.066)
    return dict(target=0.68, height=1.42, width=1.05)


def helmet(c, col, visor=True):
    A, B, HT = 0.124, 0.146, 0.158  # half width, half length, height above the rim plane
    shell = material("shell", col, 0.60, 0, ("noise", 520, 0.6, 0.0008), vary=0.22)
    # rim height by direction: phi = 0 is the front (-Y)
    def rim(phi):
        f = math.cos(phi); s = abs(math.sin(phi))
        return -0.012 + 0.034 * max(0, f) ** 1.6 - 0.052 * s ** 3 * (1 if f < 0.75 else 0.6) - 0.030 * max(0, -f) ** 1.2
    def surf(phi, t, grow=0.0):  # t: 0 top .. 1 rim
        zr = rim(phi); zt = HT; th = t * math.pi / 2
        z = zt * math.cos(th) if t <= 1 else 0
        z = zr + (zt - zr) * math.cos(th) ** 0.92
        r = math.sin(th) ** 0.86
        flare = 0.010 * max(0, t - 0.86) / 0.14
        a, b = A + grow, B + grow
        k = r + flare / 0.13
        return Vector((a * k * math.sin(phi), -b * k * math.cos(phi) * (1.03 if math.cos(phi) < 0 else 1), z + grow * math.cos(th)))
    N, M = 180, 70; V, F = [surf(0, 0)], []
    for j in range(1, M + 1):
        for i in range(N): V.append(surf(2 * math.pi * i / N, j / M))
    for i in range(N): F.append((0, 1 + (i + 1) % N, 1 + i))
    for j in range(M - 1):
        for i in range(N):
            a = 1 + j * N + i; b = 1 + j * N + (i + 1) % N; F.append((a, b, b + N, a + N))
    h = obj("shell", V, F, shell); s = h.modifiers.new("s", "SOLIDIFY"); s.thickness = 0.009; s.offset = -1
    bm = bmesh.new(); bm.from_mesh(h.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(h.data); bm.free()
    o = [h]
    o.append(tube([surf(2 * math.pi * i / 200, 1.0, -0.003) for i in range(200)], 0.0062, c["rubber"], True))
    pad = material("pad", (0.012, 0.012, 0.013), 0.95, 0, ("weave", 500, 0.5, 0.0004), sheen=0.4)
    inner = [surf(2 * math.pi * i / N, j / 40, -0.016) for j in range(1, 40) for i in range(N)]
    o.append(obj("liner", inner, [(j * N + i, j * N + (i + 1) % N, (j + 1) * N + (i + 1) % N, (j + 1) * N + i) for j in range(38) for i in range(N)], pad))
    def screw(phi, t):
        p = surf(phi, t); n = (surf(phi, t, 0.01) - p); n = Vector((n.x, n.y, 0.004)).normalized()
        q = n.to_track_quat("Z", "Y").to_euler(); o.append(cyl(0.0065, 0.004, p + n * 0.001, c["dark"], q, 0.0016)); o.append(cyl(0.0028, 0.0010, p + n * 0.0034, c["steel"], q, 0.0002, 6))
    for ph in (0.62, -0.62, 2.45, -2.45): screw(ph, 0.80)
    # webbing: flat straps from the shell to the chin cup
    web = material("web", (0.022, 0.023, 0.022), 0.8, 0, ("weave", 420, 0.9, 0.0006))
    def strap(P, w=0.0095):
        cu = bpy.data.curves.new("strap", "CURVE"); cu.dimensions = "3D"; sp = cu.splines.new("BEZIER"); sp.bezier_points.add(len(P) - 1)
        for b, q in zip(sp.bezier_points, P): b.co = q; b.handle_left_type = b.handle_right_type = "AUTO"
        cu.extrude = w; cu.bevel_depth = 0.0009; cu.resolution_u = 24; cu.twist_mode = "Z_UP"
        ob = bpy.data.objects.new("strap", cu); bpy.context.collection.objects.link(ob); cu.materials.append(web); o.append(ob)
    chin = Vector((0, -0.082, -0.128))
    for sx in (-1, 1):
        strap([Vector((sx * 0.106, -0.052, -0.005)), Vector((sx * 0.103, -0.050, -0.055)), Vector((sx * 0.072, -0.066, -0.106)), chin + Vector((sx * 0.018, 0, 0))])
        strap([Vector((sx * 0.106, 0.070, -0.020)), Vector((sx * 0.103, 0.022, -0.055)), Vector((sx * 0.098, -0.040, -0.072))])
        o.append(rbox((0.006, 0.026, 0.024), (sx * 0.102, -0.045, -0.066), c["dark"], 0.003))
    o.append(rbox((0.058, 0.014, 0.024), chin, c["rubber"], 0.007))
    if visor:
        clear = bpy.data.materials.new("visor"); clear.use_nodes = True; b = clear.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (0.80, 0.87, 0.86, 1); b.inputs["Roughness"].default_value = 0.015; b.inputs["Transmission Weight"].default_value = 1; b.inputs["IOR"].default_value = 1.49
        span, nx, nz = 1.36, 90, 40; top, bot = 0.052, -0.115; V, F = [], []
        def vp(u, v):  # u -1..1 around, v 0 top .. 1 bottom
            ph = u * span; z = top + (bot - top) * v; bulge = 0.026 + 0.012 * math.sin(v * math.pi * 0.8)
            z += 0.030 * (abs(u) ** 3) * (v ** 1.2) * 1.6
            return Vector(((A + bulge * 0.72) * math.sin(ph), -(B + bulge) * math.cos(ph) , z))
        for j in range(nz + 1):
            for i in range(nx + 1): V.append(vp(2 * i / nx - 1, j / nz))
        for j in range(nz):
            for i in range(nx): a = j * (nx + 1) + i; F.append((a, a + 1, a + nx + 2, a + nx + 1))
        vis = obj("visor", V, F, clear); s = vis.modifiers.new("s", "SOLIDIFY"); s.thickness = 0.005; o.append(vis)
        edge = [vp(-1 + 2 * i / 80, 0) for i in range(81)]
        o.append(tube(edge, 0.0062, c["rubber"]))
        o.append(tube([vp(-1 + 2 * i / 80, 1) for i in range(81)], 0.0030, c["rubber"]))
        for sx in (-1, 1):
            o.append(tube([vp(sx, i / 20) for i in range(21)], 0.0034, c["rubber"]))
            pv = vp(sx, 0.18); ph = sx * span; n = Vector((math.sin(ph), -math.cos(ph) * 0.8, 0)).normalized(); q = n.to_track_quat("Z", "Y").to_euler()
            o.append(cyl(0.021, 0.012, pv - n * 0.002, c["dark"], q, 0.003)); o.append(cyl(0.012, 0.012, pv + n * 0.007, c["steel"], q, 0.003))
            tail = [pv, Vector((sx * (A + 0.013), 0.012, 0.045)), Vector((sx * (A + 0.006), 0.045, 0.052))]; o.append(tube(tail, 0.0055, c["dark"]))
    return o


def scene_h300():
    c = common(); a = join(helmet(c, (0.020, 0.022, 0.026)), "a")
    a.rotation_euler = (math.radians(-6), 0, math.radians(-34)); a.location = (0, 0, 0.143)
    a.location.z = 0.18; st = stand(0.24, 0.085)
    for p in st: p.location.y -= 0.01
    return dict(height=0.35, width=0.36, keep=True)


def stand(height, base):  # display stand: steel disc and post
    st = material("stand", (0.03, 0.03, 0.032), 0.38, 0.9, vary=0.15)
    return [cyl(base, 0.010, (0, 0.03, 0.005), st, (0, 0, 0), 0.003, 96), cyl(0.0085, height, (0, 0.03, height / 2), st, (0, 0, 0), 0.001), cyl(0.018, 0.016, (0, 0.03, 0.018), st, (0, 0, 0), 0.004)]


def cutout(file, height, lean=0.0, sink=0.0, light=0.35, tone=(1, 1)):
    img = bpy.data.images[file]; w, h = img.size; W = height * w / h
    m = bpy.data.materials.new("photo"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = img
    hs = nt.nodes.new("ShaderNodeHueSaturation"); hs.inputs["Saturation"].default_value, hs.inputs["Value"].default_value = tone; nt.links.new(t.outputs["Color"], hs.inputs["Color"])
    nt.links.new(hs.outputs["Color"], b.inputs["Base Color"]); nt.links.new(hs.outputs["Color"], b.inputs["Emission Color"]); nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
    b.inputs["Emission Strength"].default_value = light; b.inputs["Roughness"].default_value = 1; b.inputs["Specular IOR Level"].default_value = 0
    o = obj("photo", [(-W / 2, 0, -sink), (W / 2, 0, -sink), (W / 2, 0, height - sink), (-W / 2, 0, height - sink)], [(0, 1, 2, 3)], m, False, [(0, 0), (1, 0), (1, 1), (0, 1)])
    o.rotation_euler.x = math.radians(lean); return o


# transparent margins of the cut-outs are measured in photo_scene()
def photo_scene(file, real_h, lift, base, light, tone, post_x=0.0):
    import numpy as np
    img = bpy.data.images.load(tex(file)); w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4); a = px[:, :, 3] > 0.5
    # gaps inside the cut-out (between pouches) would show the bright background: close them with shadow
    out = np.zeros_like(a); out[0], out[-1], out[:, 0], out[:, -1] = ~a[0], ~a[-1], ~a[:, 0], ~a[:, -1]
    while True:
        n = out.copy(); n[1:] |= out[:-1]; n[:-1] |= out[1:]; n[:, 1:] |= out[:, :-1]; n[:, :-1] |= out[:, 1:]; n &= ~a
        if (n == out).all(): break
        out = n
    px[~a & ~out] = (0.01, 0.009, 0.007, 1); img.pixels.foreach_set(px.ravel()); img.update(); img.name = file
    ys = np.where(a.any(1))[0]; xs = np.where(a.any(0))[0]; lo, hi = ys[0] / h, ys[-1] / h
    full = real_h / (hi - lo); o = cutout(file, full, 0, lo * full - lift, light, tone); o.location.x = -((xs[0] + xs[-1]) / 2 / w - 0.5) * full * w / h
    # something with volume behind the picture, so the floor gets a soft contact shadow
    ww = (xs[-1] - xs[0]) / w * full * w / h
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.5, location=(0, ww * 0.17 + 0.03, lift + real_h * 0.5)); s = bpy.context.object
    s.scale = (ww * 0.80, ww * 0.30, real_h * 0.80); s.visible_camera = False; s.visible_glossy = False
    for p in stand(lift + real_h * 0.5, base): p.location.x += post_x
    return dict(height=real_h + lift, width=ww)


SCENES = {  # name: (builder, hdri, hdri rotation, hdri strength, floor, floor size, key light side)
    "p100": (scene_p100, "hangar_interior", 0, 0.55, "hangar_concrete_floor", 1.6, 1),
    "p200": (scene_p200, "empty_warehouse_01", 0, 0.34, "hangar_concrete_floor", 1.6, 1),
    "p300": (scene_p300, "hangar_interior", 315, 0.55, "hangar_concrete_floor", 1.8, 1),
    "p400": (scene_p400, "minedump_flats", 225, 0.5, "brown_mud_dry", 3, 1),
    "s100": (scene_s100, "empty_warehouse_01", 135, 0.34, "hangar_concrete_floor", 2.5, 1),
    "s200": (scene_s200, "hangar_interior", 45, 0.55, "hangar_concrete_floor", 2.5, -1),
    "s300": (scene_s300, "minedump_flats", 315, 0.5, "brown_mud_dry", 3, -1),
    "h300": (scene_h300, "empty_warehouse_01", 45, 0.34, "hangar_concrete_floor", 1.6, 1),
    "h200": (lambda: photo_scene("helmet-nvg.png", 0.27, 0.035, 0.085, 0.30, (0.85, 0.85), 0.045), "minedump_flats", 270, 0.5, "brown_mud_dry", 1.8, 1),
    "c300": (lambda: photo_scene("plate-carrier-cutout.png", 0.60, 0.09, 0.15, 0.30, (0.68, 0.85)), "hangar_interior", 315, 0.55, "hangar_concrete_floor", 2, 1),
    "j100": (lambda: photo_scene("concealable-jacket-cutout.png", 0.60, 0.09, 0.15, 0.22, (0.9, 0.85)), "empty_warehouse_01", 0, 0.34, "hangar_concrete_floor", 2, 1),
}


def render(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; build, hdri, hrot, hs, floor, fsize, side = SCENES[name]
    info = build(); H = info["height"]
    if os.environ.get("HDRI"): hdri, hrot = os.environ["HDRI"], float(os.environ["HROT"])
    # set the product down on the floor
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
    for root in [o for o in sc.objects if o.type == "EMPTY" and not info.get("keep")]:
        low = 1e9
        for ch in root.children:
            ev = ch.evaluated_get(dg); me = ev.to_mesh(); mw = ev.matrix_world
            if me and len(me.vertices): low = min(low, min((mw @ v.co).z for v in me.vertices))
            ev.to_mesh_clear()
        root.location.z -= low + H * 0.012  # settle in slightly, so no light shows underneath
    # floor
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0)); fl = bpy.context.object; fl.scale = (H * 26, H * 26, 1)
    m = bpy.data.materials.new("floor"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]; fl.data.materials.append(m)
    co = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1 / fsize,) * 3; mp.inputs["Location"].default_value = (0.37, 0.21, 0)
    geo = nt.nodes.new("ShaderNodeNewGeometry"); nt.links.new(geo.outputs["Position"], mp.inputs["Vector"])
    def img(k, cs):
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(tex(f"{floor}_{k}.jpg")); t.image.colorspace_settings.name = cs; nt.links.new(mp.outputs["Vector"], t.inputs["Vector"]); return t
    d = img("diff", "sRGB"); hs_ = nt.nodes.new("ShaderNodeHueSaturation"); hs_.inputs["Value"].default_value = 0.55; hs_.inputs["Saturation"].default_value = 0.6
    nt.links.new(d.outputs["Color"], hs_.inputs["Color"]); nt.links.new(hs_.outputs["Color"], b.inputs["Base Color"])
    rg = img("rough", "Non-Color"); mr = nt.nodes.new("ShaderNodeMath"); mr.operation = "MULTIPLY"; mr.inputs[1].default_value = 0.72 if "concrete" in floor else 1
    nt.links.new(rg.outputs["Color"], mr.inputs[0]); nt.links.new(mr.outputs["Value"], b.inputs["Roughness"])
    nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(img("nor_gl", "Non-Color").outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    # the floor fades into the photographed surroundings
    ln = nt.nodes.new("ShaderNodeVectorMath"); ln.operation = "LENGTH"; nt.links.new(geo.outputs["Position"], ln.inputs[0])
    fr = nt.nodes.new("ShaderNodeMapRange"); fr.inputs["From Min"].default_value = H * 4; fr.inputs["From Max"].default_value = H * 11; fr.inputs["To Min"].default_value = 1; fr.inputs["To Max"].default_value = 0
    nt.links.new(ln.outputs["Value"], fr.inputs["Value"]); nt.links.new(fr.outputs["Result"], b.inputs["Alpha"])
    # surroundings
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes["Background"]
    e = nt.nodes.new("ShaderNodeTexEnvironment"); e.image = bpy.data.images.load(tex(hdri + ".hdr")); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value = (0, 0, math.radians(hrot))
    co = nt.nodes.new("ShaderNodeTexCoord"); nt.links.new(co.outputs["Generated"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], e.inputs["Vector"])
    hsv = nt.nodes.new("ShaderNodeHueSaturation"); hsv.inputs["Saturation"].default_value = 0.3 if hdri == "hangar_interior" else 0.6; nt.links.new(e.outputs["Color"], hsv.inputs["Color"]); nt.links.new(hsv.outputs["Color"], bg.inputs["Color"]); bg.inputs["Strength"].default_value = hs
    # lights: big soft key, cool rim from behind
    def area(loc, size, power, color):
        l = bpy.data.lights.new("l", "AREA"); l.size = size * H; l.energy = power * H * H; l.color = color
        o = bpy.data.objects.new("l", l); bpy.context.collection.objects.link(o); o.location = Vector(loc) * H; o.rotation_euler = (Vector((0, 0, H * 0.5)) - o.location).to_track_quat("-Z", "Y").to_euler()
    area((-1.9 * side, -2.0, 2.2), 1.3, 62, (1, 0.965, 0.92)); area((1.9 * side, 1.5, 1.9), 0.9, 75, (0.80, 0.90, 1)); area((-1.6 * side, 1.9, 1.3), 0.7, 10, (1, 0.93, 0.85))
    # camera: product at 72% of the width, sharp; surroundings out of focus
    cam = bpy.data.cameras.new("c"); co_ = bpy.data.objects.new("c", cam); bpy.context.collection.objects.link(co_); sc.camera = co_
    cam.lens = 62; cam.sensor_width = 36
    vis = max(H / 0.70, info["width"] / 0.40 * 941 / 1672 * 1.0); dist = vis * cam.lens / (36 * 941 / 1672)
    co_.location = (0, -dist, H * 0.62); aim = Vector((0, 0, H * 0.46)); co_.rotation_euler = (aim - co_.location).to_track_quat("-Z", "Y").to_euler()
    cam.shift_x = -0.215; cam.shift_y = 0.0
    cam.dof.use_dof = True; cam.dof.focus_distance = dist - info["width"] * 0.12; cam.dof.aperture_fstop = 62 / 1000 / (0.013 * dist)  # same blur whatever the product size
    # render
    sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = SAMPLES; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.03
    cy.use_denoising = True; cy.denoiser = "OPENIMAGEDENOISE"; cy.max_bounces = 8; cy.transparent_max_bounces = 12; cy.caustics_reflective = cy.caustics_refractive = False; cy.sample_clamp_indirect = 4
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1672, 941, SCALE
    sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"
    sc.render.image_settings.file_format = "PNG"; sc.render.filepath = os.path.join(OUT, name + os.environ.get("HROT", "") + ".png")
    bpy.ops.render.render(write_still=True)
    print("DONE", name, flush=True)


for n in NAMES or list(SCENES): render(n)
