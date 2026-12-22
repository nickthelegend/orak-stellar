"""Orak flip phone -> GLB. Proportions measured from photos of the real phone.
Run: blender -b --factory-startup -P model/build.py -- apps/web/public/device/9-browser-review.png model/tektur-700.ttf out.glb
(<screen.png> is only a stand-in: the site draws the firmware's live picture on the node "Screen".)
Copyright (c) 2026 Nivesh Gajengi. MIT License. The font is Tektur, SIL Open Font License 1.1: OFL.txt.
Millimetres while modelling, metres in the file. X right, Y along the phone, Z towards you."""
import bpy, math, sys, random, json, struct
import numpy as np
from mathutils import Matrix

SCREEN, FONT, OUT = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
S = 0.001
AXIS_Z = 1.2
col = bpy.context.scene.collection


# ---------------------------------------------------------------- materials
def normal_map():
    """Fine sparkle plus faint print layers, tileable."""
    n, rng = 512, np.random.default_rng(7)
    f = np.fft.fft2(rng.standard_normal((n, n)))
    k = np.hypot(*np.meshgrid(np.fft.fftfreq(n), np.fft.fftfreq(n)))
    grain = np.real(np.fft.ifft2(f * np.exp(-((k - 0.16) / 0.10) ** 2)))
    soft = np.real(np.fft.ifft2(f * np.exp(-((k - 0.02) / 0.02) ** 2)))
    y = np.arange(n)[:, None] / n
    h = grain / grain.std() * 0.8 + soft / soft.std() * 0.12 + 0.3 * np.sin(2 * np.pi * 64 * y)
    dx, dy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)
    v = np.dstack([-dx * 0.22, -dy * 0.22, np.ones_like(h)])
    v /= np.linalg.norm(v, axis=2, keepdims=True)
    px = np.ones((n, n, 4), np.float32)
    px[..., :3] = v * 0.5 + 0.5
    im = bpy.data.images.new("frost_normal", n, n)
    im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(px.ravel())
    im.pack()
    return im


NRM = normal_map()


def sparkle(name, base, spread, specks, seed):
    """The glitter in the real print: bright and dark flecks about 0.3 mm wide, tileable."""
    n, rng = 512, np.random.default_rng(seed)
    v = np.zeros((n, n))
    yy, xx = np.mgrid[-6:7, -6:7]
    for _ in range(specks):
        x, y, rad = rng.integers(n), rng.integers(n), rng.uniform(1.6, 3.6)
        a = (1 if rng.random() < 0.72 else -0.6) * rng.uniform(0.25, 1) ** 1.6
        v[np.ix_((y + yy[:, 0]) % n, (x + xx[0]) % n)] += a * np.exp(-(xx ** 2 + yy ** 2) / rad ** 2)
    lin = np.clip(np.array(base)[None, None] * (1 + 0 * v[..., None]) + spread * v[..., None], 0.002, 1)
    px = np.ones((n, n, 4), np.float32)
    px[..., :3] = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    im = bpy.data.images.new(name, n, n)
    im.pixels.foreach_set(px.ravel())
    im.pack()
    return im


def mat(name, color, rough=0.5, metal=0.0, trans=0.0, emit=None, power=0.0, bump=0.0, coat=0.0, tex=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt, b = m.node_tree, m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Transmission Weight"].default_value = trans
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["IOR"].default_value = 1.45
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = power
    if bump:
        t, nm = nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeNormalMap")
        t.image, nm.inputs["Strength"].default_value = NRM, bump
        nt.links.new(t.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    if tex:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = tex
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    m.use_backface_culling = True
    return m


GLIT = sparkle("frost_sparkle", (0.80, 0.82, 0.83), 0.42, 1500, 11)
GRIT = sparkle("panel_sparkle", (0.072, 0.075, 0.078), 0.20, 2600, 12)
FROST = mat("Frost", (0.88, 0.90, 0.91), 0.40, trans=0.66, bump=0.8, tex=GLIT)
FROST2 = mat("FrostHinge", (0.84, 0.86, 0.87), 0.46, trans=0.50, bump=0.8, tex=GLIT)
PANEL = mat("KeypadPanel", (0.045, 0.047, 0.05), 0.8, bump=1.6, tex=GRIT)
KEY = mat("Key", (0.004, 0.004, 0.005), 0.38, coat=0.3)
INK = mat("Legend", (0.92, 0.92, 0.90), 0.5)
MARK = mat("Mark", (0.02, 0.02, 0.02), 0.6)
GLASS = mat("ScreenGlass", (0.004, 0.004, 0.006), 0.12, coat=0.6)
PCB = mat("Board", (0.02, 0.09, 0.06), 0.6)
CHIP = mat("Chip", (0.02, 0.02, 0.022), 0.5)
STEEL = mat("Steel", (0.62, 0.63, 0.65), 0.32, metal=1.0)
BLUE = mat("Expander", (0.02, 0.07, 0.35), 0.5)
SLOT = mat("Slot", (0.01, 0.01, 0.01), 0.9)
AMBER = mat("LED_orange", (0.5, 0.16, 0.02), 0.5, emit=(1.0, 0.36, 0.0), power=2.7)
RED = mat("LED_red", (0.5, 0.02, 0.01), 0.5, emit=(1.0, 0.012, 0.006), power=5.0)
WIRES = [mat("Wire" + n, c, 0.5) for n, c in (("Red", (0.55, 0.03, 0.03)), ("Yellow", (0.75, 0.5, 0.03)), ("Green", (0.03, 0.35, 0.12)), ("Blue", (0.04, 0.12, 0.6)))]
scr = bpy.data.materials.new("Screen")
scr.use_nodes = True
b = scr.node_tree.nodes["Principled BSDF"]
t = scr.node_tree.nodes.new("ShaderNodeTexImage")
t.image = bpy.data.images.load(SCREEN)
t.image.pack()
b.inputs["Base Color"].default_value = (0, 0, 0, 1)
b.inputs["Roughness"].default_value = 0.2
scr.node_tree.links.new(t.outputs["Color"], b.inputs["Emission Color"])
b.inputs["Emission Strength"].default_value = 1.0


# ---------------------------------------------------------------- shapes
def empty(name, parent=None, at=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    col.objects.link(o)
    o.parent, o.location = parent, [v * S for v in at]
    return o


def finish(name, me, material, parent, at, angle=35):
    """Metres, box-projected UVs, smooth shading by angle."""
    me.transform(Matrix.Scale(S, 4))
    me.materials.clear()
    me.materials.append(material)
    uv = (me.uv_layers.active or me.uv_layers.new(name="UVMap")).data
    for p in me.polygons:
        a = [abs(c) for c in p.normal]
        i, j = ((1, 2), (0, 2), (0, 1))[a.index(max(a))]
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (c[i] / (24 * S), c[j] / (24 * S))
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(angle))
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.parent, o.location = parent, [v * S for v in at]
    return o


def curve_mesh(cu):
    o = bpy.data.objects.new("tmp", cu)
    col.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bpy.data.objects.remove(o)
    return me


def rrect(cu, w, h, r, cx=0, cy=0):
    """Rounded rectangle as a closed bezier spline."""
    k, x, y = r * 0.5523, w / 2, h / 2
    pts = [((x, y - r), (x, y - r - k), (x, y - r + k)), ((x - r, y), (x - r + k, y), (x - r - k, y)),
           ((-x + r, y), (-x + r + k, y), (-x + r - k, y)), ((-x, y - r), (-x, y - r + k), (-x, y - r - k)),
           ((-x, -y + r), (-x, -y + r + k), (-x, -y + r - k)), ((-x + r, -y), (-x + r - k, -y), (-x + r + k, -y)),
           ((x - r, -y), (x - r - k, -y), (x - r + k, -y)), ((x, -y + r), (x, -y + r - k), (x, -y + r + k))]
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(7)
    for bp, (c, l, rr) in zip(sp.bezier_points, pts):
        bp.co, bp.handle_left, bp.handle_right = [(q[0] + cx, q[1] + cy, 0) for q in (c, l, rr)]
        bp.handle_left_type = bp.handle_right_type = "FREE"
    sp.use_cyclic_u = True


def plate(name, w, h, r, z0, z1, bevel, material, parent, at=(0, 0, 0), hole=None, res=8, seg=3):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.fill_mode, cu.resolution_u, cu.bevel_resolution = "2D", "BOTH", res, seg
    cu.extrude, cu.bevel_depth, cu.offset = (z1 - z0) / 2 - bevel, bevel, -bevel
    rrect(cu, w, h, r)
    if hole:
        rrect(cu, *hole)
    me = curve_mesh(cu)
    me.transform(Matrix.Translation((0, 0, (z0 + z1) / 2)))
    return finish(name, me, material, parent, at)


def barrel(name, x0, x1, r, material, parent, bevel=0.9, seg=40):
    """Hinge knuckle along X with softened rims."""
    prof = [(x0, 0), (x0, r - bevel), (x0 + bevel * 0.3, r - bevel * 0.3), (x0 + bevel, r), (x1 - bevel, r), (x1 - bevel * 0.3, r - bevel * 0.3), (x1, r - bevel), (x1, 0)]
    v, f = [], []
    for x, rr in prof:
        for i in range(seg):
            a = 2 * math.pi * i / seg
            v.append((x, rr * math.cos(a), rr * math.sin(a)))
    for j in range(len(prof) - 1):
        for i in range(seg):
            n = (i + 1) % seg
            f.append((j * seg + i, j * seg + n, (j + 1) * seg + n, (j + 1) * seg + i))
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    me.validate()
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    return finish(name, me, material, parent, (0, 0, 0), 50)


def text(name, s, size, material, parent, at):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body, cu.size, cu.font = s, size, font
    cu.align_x, cu.align_y = "CENTER", "CENTER"
    cu.resolution_u = 4
    me = curve_mesh(cu)
    ys, xs = [v.co.y for v in me.vertices], [v.co.x for v in me.vertices]
    me.transform(Matrix.Translation((-(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, 0)))
    return finish(name, me, material, parent, at)


def wire(name, pts, r, material, parent):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = "3D", r, 1, 6
    sp = cu.splines.new("NURBS")
    sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        p.co = (*c, 1)
    sp.use_endpoint_u, sp.order_u = True, 4
    return finish(name, curve_mesh(cu), material, parent, (0, 0, 0))


font = bpy.data.fonts.load(FONT)
rnd = random.Random(3)

# ---------------------------------------------------------------- the phone
root = empty("Orak")
bottom = empty("Bottom", root, (0, 0, AXIS_Z))
top = empty("Top", root, (0, 0, AXIS_Z))
Z = -AXIS_Z                                     # front faces sit just behind the hinge axis

# top half: frame, screen, board and its lights
cy = 65.5
plate("Top_Case", 64, 113, 9.5, Z - 15, Z - 1.6, 2.4, FROST, top, (0, cy, 0))
plate("Top_Frame", 60.5, 109.5, 8, Z - 2.2, Z, 0.55, FROST, top, (0, cy, 0), hole=(52.4, 79.4, 1.6, 0, -1))
plate("Screen_Glass", 52.6, 79.6, 1.4, Z - 2.4, Z - 1.25, 0.1, GLASS, top, (0, cy - 1, 0), seg=1)
me = bpy.data.meshes.new("Screen")
me.from_pydata([(-24.6, -36.9, 0), (24.6, -36.9, 0), (24.6, 36.9, 0), (-24.6, 36.9, 0)], [], [(0, 1, 2, 3)])
screen = finish("Screen", me, scr, top, (0, cy - 1.4, Z - 1.12))
for li, q in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
    me.uv_layers.active.data[li].uv = q
plate("Top_Board", 56, 103, 2, Z - 9, Z - 7.4, 0.1, PCB, top, (0, cy, 0), seg=1)
plate("Radio", 18, 25, 0.8, Z - 11.8, Z - 9, 0.2, STEEL, top, (-12, cy + 22, 0), seg=1)
plate("Usb", 9.2, 7.4, 1.4, Z - 9.8, Z - 6.6, 0.3, STEEL, top, (0, cy + 53.6, 0), seg=1)
plate("LED_orange", 36, 3.2, 1.2, Z - 5.6, Z - 4.6, 0.2, AMBER, top, (0, cy + 47.4, 0), seg=1)
plate("LED_orange_2", 9, 4.4, 1.2, Z - 5.6, Z - 4.6, 0.2, AMBER, top, (-15.5, cy - 48.3, 0), seg=1)
plate("LED_red", 3.6, 3.6, 1.4, Z - 4.4, Z - 3.4, 0.2, RED, top, (14.5, cy - 48.3, 0), seg=1)
plate("Top_Chip", 13, 6, 0.5, Z - 6.8, Z - 5, 0.2, CHIP, top, (0, cy - 48.2, 0), seg=1)

# hinge: three barrels between two ears
for n, x0, x1, own in (("Hinge_L", -25.2, -7.6, top), ("Hinge_C", -7.1, 5.1, bottom), ("Hinge_R", 5.6, 25.2, top), ("Ear_L", -32.4, -25.7, bottom), ("Ear_R", 25.7, 32.4, bottom)):
    barrel(n, x0, x1, 8.6 if n.startswith("Hinge") else 9.0, FROST2, own)
for n, x, w, own, sgn in (("Neck_L", -16.4, 17.2, top, 1), ("Neck_R", 15.4, 19.2, top, 1), ("Neck_C", -1, 11.8, bottom, -1), ("Neck_EL", -28.4, 6, bottom, -1), ("Neck_ER", 28.4, 6, bottom, -1)):
    plate(n, w, 9, 1.6, Z - 8.6, Z - 3.4, 1.2, FROST2, own, (x, sgn * 7.6, 0), seg=3)

# bottom half: case, mark, keypad, what you can see through it
by = -68.8
plate("Bottom_Case", 64, 119, 9.5, Z - 15, Z - 1.6, 2.4, FROST, bottom, (0, by, 0))
plate("Bottom_Frame", 60.5, 115.5, 8, Z - 2.2, Z, 0.55, FROST, bottom, (0, by, 0), hole=(53.4, 69.4, 3, 0, 4.6))
plate("Keypad_Panel", 53.4, 69.4, 3, Z - 2.6, Z - 0.7, 0.3, PANEL, bottom, (0, by + 4.6, 0), seg=2)
plate("Bottom_Tab", 17, 8, 1.6, Z - 12, Z - 6, 0.8, FROST2, bottom, (17, by - 61.5, 0), seg=2)
text("Mark", "ORAK", 8.2, MARK, bottom, (0, -20.4, Z + 0.06))
for i in range(4):
    plate(f"Slot_{i}", 0.5, 13, 0.24, Z - 9.4, Z - 7.6, 0.05, SLOT, bottom, (-31.95, -34 - i * 23, 0), seg=1)
plate("Expander", 15, 26, 0.8, Z - 7.4, Z - 6, 0.1, BLUE, bottom, (12, -113, 0), seg=1)
plate("Expander_Chip", 6, 10, 0.4, Z - 6, Z - 4.4, 0.1, CHIP, bottom, (12, -113, 0), seg=1)
for i, w in enumerate(WIRES + WIRES[:1]):
    x = -14 + i * 4.4
    wire(f"Wire_{i}", [(x * 0.5, -12.5, Z - 7), (x * 0.8 + rnd.uniform(-4, 4), -18, Z - 4.8), (x + rnd.uniform(-5, 5), -26, Z - 5), (x, -40, Z - 6)], 0.6, w, bottom)
    wire(f"Loop_{i}", [(x, -96, Z - 6), (x - 8 + rnd.uniform(-5, 5), -112, Z - 4.6), (x + rnd.uniform(-9, 5), -122, Z - 4.4), (6 + i * 1.6, -120, Z - 5), (7 + i * 1.4, -112, Z - 5.6)], 0.6, w, bottom)

names = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["*", "0", "#"]]
for r, row in enumerate(names):
    for c, ch in enumerate(row):
        n = {"*": "star", "#": "hash"}.get(ch, ch)
        k = empty(f"Key_{n}", bottom, ((c - 1) * 15.2, by + 4.6 + (1.5 - r) * 15.4, Z))
        plate(f"Cap_{n}", 10.8, 10.8, 2.6, -1.0, 2.1, 0.75, KEY, k, res=6)
        text(f"Glyph_{n}", ch, 8.4 if ch != "*" else 11, INK, k, (0, 0, 2.14))

# fold: 0 is flat open, pi is shut. It rests slightly bent, like the real one in the hand.
top.rotation_mode = "XYZ"
REST = math.radians(9)
sc = bpy.context.scene
sc.render.fps = 30
for i in range(25):
    u = i / 24
    e = u * u * u * (u * (6 * u - 15) + 10)
    top.rotation_euler.x = REST + (math.pi - REST) * e
    top.keyframe_insert("rotation_euler", frame=i)
top.animation_data.action.name = "Close"
sc.frame_start, sc.frame_end = 0, 24
sc.frame_set(0)

bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=False, export_animations=True, export_image_format="WEBP", export_image_quality=88, export_extras=False)

# volume thickness: Blender has no plain socket for it, so write it into the file
d = open(OUT, "rb").read()
n = struct.unpack("<I", d[12:16])[0]
g, rest = json.loads(d[20:20 + n]), d[20 + n:]
for m in g["materials"]:
    if m["name"].startswith("Frost"):
        m.setdefault("extensions", {})["KHR_materials_volume"] = {"thicknessFactor": 0.0025, "attenuationDistance": 0.03, "attenuationColor": [0.86, 0.91, 0.94]}
g.setdefault("extensionsUsed", [])
if "KHR_materials_volume" not in g["extensionsUsed"]:
    g["extensionsUsed"].append("KHR_materials_volume")
g["asset"]["copyright"] = "(c) 2026 Nivesh Gajengi, MIT"
j = json.dumps(g, separators=(",", ":")).encode()
j += b" " * (-len(j) % 4)
open(OUT, "wb").write(struct.pack("<III", 0x46546C67, 2, 20 + len(j) + len(rest)) + struct.pack("<II", len(j), 0x4E4F534A) + j + rest)
tri = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
print("ORAK", len(g["nodes"]), "nodes", tri, "triangles", round((20 + len(j) + len(rest)) / 1024), "KB", g["extensionsUsed"])
