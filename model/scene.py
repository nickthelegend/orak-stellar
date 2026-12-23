"""The Orak lying on a table at night, picked up and flipped open: the pictures the site plays when it rings.
One path-traced scene, so the phone, the table, the lamps inside the case and their light on the table agree. The lamps and the
screen are rendered on their own ("passes"): the page adds them up, so the ringing and the screen's light are live.
Run: blender -b --factory-startup -P model/scene.py -- <out folder> [--view wide|tall] [--frames 0,1,..|all] [--pass day,amber,red,screen]
                                                       [--scale 1] [--lamps 1] [--samples 64]
Copyright (c) 2026 Nivesh Gajengi. MIT License."""
import bpy, json, math, os, sys
from mathutils import Euler, Matrix, Quaternion, Vector

here = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index("--") + 1:]
out = argv[0]
opt = dict(zip(argv[1::2], argv[2::2]))
VIEW = opt.get("--view", "wide")
SCALE = float(opt.get("--scale", 1))
LAMPS = float(opt.get("--lamps", SCALE))  # the light passes are smooth: they need fewer pixels
SAMPLES = int(opt.get("--samples", 64))
PASSES = opt.get("--pass", "day,amber,red,screen").split(",")
os.makedirs(out, exist_ok=True)

# the phone itself: build.py's own shapes, up to the point where it writes its file
src = open(os.path.join(here, "build.py")).read().split("# fold: 0 is flat open")[0]
sys.argv = ["", "--", os.path.join(here, "../apps/web/public/device/9-browser-review.png"), os.path.join(here, "tektur-700.ttf"), "none"]
exec(compile(src, "build.py", "exec"), globals())
MM = 0.001


for o in list(bpy.data.objects):
    if o.name == "Top_Board":
        o.scale, o.location.y = (0.86, 0.74, 1), o.location.y - 7 * MM
    elif o.name == "Radio":
        o.location.y -= 14 * MM


# ---------------------------------------------------------------- materials
def nodes(m):
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    def new(kind, **inputs):
        n = nt.nodes.new("ShaderNode" + kind)
        for k, v in inputs.items():
            n.inputs[k.replace("_", " ")].default_value = v
        return n
    return nt, o, new


def milk(m, body, light, clear):
    """Printed resin, two millimetres thick over a hollow: it scatters what falls on it, and lets through what is lit inside."""
    nt, o, new = nodes(m)
    link = nt.links.new
    grain, bump = new("TexNoise", Scale=420.0, Detail=3.0, Roughness=0.6), new("Bump", Strength=0.05, Distance=0.0004)
    link(grain.outputs[0], bump.inputs["Height"])
    d, t = new("BsdfDiffuse", Color=(*body, 1)), new("BsdfTranslucent", Color=(*light, 1))
    r = new("BsdfRefraction", Color=(*light, 1), Roughness=0.62, IOR=1.12)
    g = new("BsdfGlossy", Color=(1, 1, 1, 1), Roughness=0.36)
    f = new("Fresnel", IOR=1.42)
    a, b, c = new("MixShader", Fac=0.56), new("MixShader", Fac=clear), new("MixShader")
    link(d.outputs[0], a.inputs[1]); link(t.outputs[0], a.inputs[2])
    link(a.outputs[0], b.inputs[1]); link(r.outputs[0], b.inputs[2])
    link(f.outputs[0], c.inputs[0]); link(b.outputs[0], c.inputs[1]); link(g.outputs[0], c.inputs[2])
    for n in (d, g, f):
        link(bump.outputs[0], n.inputs["Normal"])
    link(c.outputs[0], o.inputs[0])
    m.use_backface_culling = False


milk(FROST, (0.80, 0.85, 0.84), (0.95, 0.95, 0.92), 0.17)
milk(FROST2, (0.76, 0.81, 0.80), (0.95, 0.95, 0.92), 0.12)


def lamp(m, colour, power):
    nt, o, new = nodes(m)
    e = new("Emission", Color=(*colour, 1), Strength=power)
    nt.links.new(e.outputs[0], o.inputs[0])
    return e.inputs["Strength"]


amber, red = lamp(AMBER, (1.0, 0.40, 0.055), 1), lamp(RED, (1.0, 0.035, 0.02), 1)
nt, o_, new = nodes(scr)
glass = new("BsdfPrincipled", Base_Color=(0.004, 0.005, 0.005, 1), Roughness=0.16)
nt.links.new(glass.outputs[0], o_.inputs[0])
shine = glass.inputs["Emission Strength"]
glass.inputs["Emission Color"].default_value = (1, 1, 1, 1)
for m, rough in ((KEY, 0.42), (GLASS, 0.14)):
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = rough
PANEL.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.62

# the table: dark green, satin, a little uneven, so what stands on it is mirrored softly
top_m = bpy.data.materials.new("Table")
nt, o_, new = nodes(top_m)
w = new("TexNoise", Scale=26.0, Detail=5.0, Roughness=0.62)
ramp = new("MapRange"); ramp.inputs[3].default_value, ramp.inputs[4].default_value = 0.24, 0.40
p = new("BsdfPrincipled", Base_Color=(0.0085, 0.030, 0.0235, 1), IOR=1.46)
b = new("Bump", Strength=0.035, Distance=0.0006)
fine = new("TexNoise", Scale=900.0, Detail=2.0)
nt.links.new(w.outputs[0], ramp.inputs[0]); nt.links.new(ramp.outputs[0], p.inputs["Roughness"])
nt.links.new(fine.outputs[0], b.inputs["Height"]); nt.links.new(b.outputs[0], p.inputs["Normal"])
nt.links.new(p.outputs[0], o_.inputs[0])
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
table = bpy.context.object
table.data.materials.append(top_m)

# ---------------------------------------------------------------- light
def area(name, at, to, size, power, colour):
    l = bpy.data.lights.new(name, "AREA")
    l.shape, l.size, l.size_y, l.energy, l.color = "RECTANGLE", size[0], size[1], power, colour
    o = bpy.data.objects.new(name, l)
    col.objects.link(o)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    return l


LIGHTS = [
    area("Window", (0.42, 0.62, 0.46), (0.06, 0, 0.02), (0.52, 0.13), 1.05, (0.78, 0.97, 0.90)),
    area("Sky", (-0.30, -0.10, 0.95), (0, 0, 0.03), (0.60, 0.40), 3.6, (0.86, 0.95, 0.90)),
]
DAY = [l.energy for l in LIGHTS]
sc = bpy.context.scene
sc.world = bpy.data.worlds.new("Night")
sc.world.use_nodes = True
sky = sc.world.node_tree.nodes["Background"].inputs
sky[0].default_value = (0.30, 0.62, 0.52, 1)

# ---------------------------------------------------------------- the camera, and the two places the phone is in
cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
col.objects.link(cam)
sc.camera = cam
W, H = (2000, 900) if VIEW == "wide" else (640, 844)  # height is what the page fits; the width is there to be cropped
cam.data.sensor_fit, cam.data.sensor_height, cam.data.lens = "VERTICAL", 24, 50
EYE = Vector((0, -0.365, 0.300))
AIM = Vector((0, 0.0, 0.0)) if VIEW == "wide" else Vector((0, 0.03, 0.0))
cam.location = EYE
look = (AIM - EYE).to_track_quat("-Z", "Y")
cam.rotation_euler = look.to_euler()
cam.data.clip_start = 0.01
bpy.context.view_layer.update()
right, up, back = (look @ Vector(v) for v in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))
mm_px = lambda dist: (24 / 50 * dist) / H  # metres one CSS pixel covers at that distance

root.rotation_mode = top.rotation_mode = "QUATERNION"
LYING = 15.0 * MM
if VIEW == "wide":
    REST = dict(at=Vector((0.112, -0.052, LYING)), turn=math.radians(-152), screen=360, centre=(0, 6))
else:
    REST = dict(at=Vector((0.004, -0.050, LYING)), turn=math.radians(-158), screen=322, centre=(0, 74))
shut_q = Quaternion((0, 0, 1), REST["turn"])
SCREEN_MID = Vector((0, 65.5 - 1.4, 0)) * MM
# in the hand: the lid square to the eye, a little turned so it is seen to be a thing; the lower half falls away towards you
LEAN = Euler((math.radians(-3.5), math.radians(7), 0)).to_quaternion()
BEND = math.radians(24)
dist = 50 / 24 * H * (73.8 * MM / (REST["screen"] * 1.5))
hand_top = look @ LEAN  # the lid's own directions
hand_q = hand_top @ Quaternion((1, 0, 0), -BEND)  # the lower half's
cx, cy_ = REST["centre"]
mid = EYE - back * dist + right * cx * mm_px(dist) + up * cy_ * mm_px(dist)
axis = mid - hand_top @ (SCREEN_MID)  # where the hinge goes
hand_at = axis - hand_q @ Vector((0, 0, AXIS_Z * MM))

FRAMES = 32
def ease(u, a=0.0, b=1.0):
    u = min(1, max(0, (u - a) / (b - a)))
    return u * u * u * (u * (6 * u - 15) + 10)


def pose(i):
    u = i / FRAMES
    go, turn, fold = ease(u, 0, 1), ease(u, 0.0, 0.86), ease(u, 0.16, 1.0)
    at = REST["at"].lerp(hand_at, go)
    at.z += 0.028 * math.sin(math.pi * go) * (1 - go)
    root.location = at
    root.rotation_quaternion = shut_q.slerp(hand_q, turn)
    top.rotation_quaternion = Quaternion((1, 0, 0), math.pi + (BEND - math.pi) * fold)
    bpy.context.view_layer.update()
    m = top.matrix_world @ Vector((0, 65.5 * MM, 0))
    if i == int(i):
        for o in (root, top):
            o.keyframe_insert("rotation_quaternion", frame=i)
        root.keyframe_insert("location", frame=i)
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = max(0.05, (EYE - m).dot(back))
    cam.data.dof.aperture_fstop = 9 + 5 * go


def corners():
    """The four corners of the screen in CSS pixels, from the top left, clockwise."""
    got = []
    for x, y in ((-24.6, 36.9), (24.6, 36.9), (24.6, -36.9), (-24.6, -36.9)):
        p = cam.matrix_world.inverted() @ (screen.matrix_world @ Vector((x * MM, y * MM, 0)))
        k = 50 / 24 * H / -p.z
        got.append([round(W / 2 + p.x * k, 2), round(H / 2 - p.y * k, 2)])
    return got


# ---------------------------------------------------------------- render
sc.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "METAL"
c = sc.cycles
c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = "GPU", SAMPLES, True, 0.012
c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 12, 6, 4, 10, 8
c.sample_clamp_indirect, c.caustics_refractive, c.caustics_reflective = 4.0, True, False
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.render.image_settings.file_format = "OPEN_EXR"
sc.render.image_settings.color_depth = "16"
sc.render.use_persistent_data = True

POWER = dict(amber=110.0, red=300.0, screen=4.0)
def only(which):
    """Lights one thing. "empty": by day, and nobody left the phone there."""
    for o in bpy.data.objects:
        if o.type == "MESH" and o is not table:
            o.hide_render = which == "empty"
    which = "day" if which == "empty" else which
    for l, e in zip(LIGHTS, DAY):
        l.energy = e if which == "day" else 0
    sky[1].default_value = 0.022 if which == "day" else 0
    amber.default_value = POWER["amber"] if which == "amber" else 0
    red.default_value = POWER["red"] if which == "red" else 0
    shine.default_value = POWER["screen"] if which == "screen" else 0


todo = range(FRAMES + 1) if opt.get("--frames", "all") == "all" else [int(x) for x in opt["--frames"].split(",")]
info = {"w": W, "h": H, "frames": FRAMES, "screen": {}}
for i in range(FRAMES + 1):
    pose(i)
    info["screen"][i] = corners()
json.dump(info, open(os.path.join(out, f"{VIEW}.json"), "w"))
sc.render.use_motion_blur, sc.render.motion_blur_shutter = len(todo) > 2, 0.5
for i in todo:
    pose(i)
    sc.frame_set(i)
    for w in PASSES:
        only(w)
        sc.render.resolution_percentage = round(100 * (SCALE if w in ("day", "empty") else LAMPS))
        sc.render.filepath = os.path.join(out, f"{VIEW}-{i:02d}-{w}.exr")
        bpy.ops.render.render(write_still=True)
        print("DONE", sc.render.filepath, flush=True)
