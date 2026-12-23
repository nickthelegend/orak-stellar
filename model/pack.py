"""Turns scene.py's EXR passes into what the page loads: <Blender>/python3 model/pack.py <frames folder>
Each frame is two pictures: the table by daylight, and the three lights side by side as grey levels (amber | red | screen): a lamp
has one colour, so its light needs only a strength. The shader (apps/web/src/table) undoes the curves below and adds them up.
Copyright (c) 2026 Nivesh Gajengi. MIT License."""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mix import curve, exr, srgb

src, dst = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), "../apps/web/public/table")
os.makedirs(dst, exist_ok=True)
DAY = 3.0  # the scene is dark: it is stored three times brighter, so its shades survive 8 bits
TOP = dict(amber=24.0, red=44.0, screen=4.6)


def webp(a, path, q):
    """a: 0..1, h x w x 3. A little noise before rounding keeps slow gradients from turning into steps."""
    h, w = a.shape[:2]
    a = (a * 255 + np.random.default_rng(7).uniform(-0.5, 0.5, (h, w, 1))).clip(0, 255).round().astype(np.uint8)
    png = path + ".png"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-i", "-", png], input=a.tobytes(), check=True)
    subprocess.run(["cwebp", "-quiet", "-m", "6", "-sharp_yuv", "-sns", "0", "-f", "15", "-q", str(q), png, "-o", path], check=True)
    os.remove(png)


out = {}
for view in ("wide", "tall"):
    info = json.load(open(f"{src}/{view}.json"))
    out[view] = dict(w=info["w"], h=info["h"], screen=[info["screen"][str(i)] for i in range(info["frames"] + 1)])


def frame(at):
    view, i = at
    still = i in (0, len(out[view]["screen"]) - 1)
    webp(srgb(np.clip(exr(f"{src}/{view}-{i:02d}-day.exr") * DAY, 0, 1)), f"{dst}/{view}-{i:02d}.webp", 95 if still else 88)
    lights = np.concatenate([np.clip(exr(f"{src}/{view}-{i:02d}-{k}.exr").max(axis=2) / v, 0, 1) ** (1 / 3) for k, v in TOP.items()], axis=1)
    webp(np.repeat(lights[:, :, None], 3, axis=2), f"{dst}/{view}-{i:02d}-l.webp", 94 if still else 86)


with ThreadPoolExecutor(3) as pool:
    list(pool.map(frame, [(v, i) for v in out for i in range(len(out[v]["screen"]))]))
json.dump(out, open(os.path.join(dst, "../../src/table/frames.json"), "w"))

# whole pictures: the lid alone for smaller places, both framings for a browser without WebGL, and the table when it is gone
def whole(name, view, i, lamps, day=1.0, box=None, scale=1.0, q=92):
    a = exr(f"{src}/{view}-{i:02d}-day.exr") * day
    for k, v in lamps.items():
        l = exr(f"{src}/{view}-{i:02d}-{k}.exr")
        if l.shape != a.shape:
            f = a.shape[0] // l.shape[0]
            for _ in range(f // 2):
                l = np.repeat(np.repeat(l, 2, 0), 2, 1)
                l = (l + np.roll(l, 1, 0) + np.roll(l, 1, 1) + np.roll(l, (1, 1), (0, 1))) / 4
            l = l[: a.shape[0], : a.shape[1]]
        a[: l.shape[0], : l.shape[1]] += v * l
    k = a.shape[0] / out[view]["h"]
    if box:
        x, y, w, h = (round(v * k) for v in box)
        a = a[y : y + h, x : x + w]
    webp(srgb(curve(a)), f"{dst}/{name}.webp", q)

LID = (690, 0, 620, 900)
last = len(out["wide"]["screen"]) - 1
for name, lamps in dict(off={}, ask=dict(amber=0.34), bad=dict(red=0.6)).items():
    whole(f"lid-{name}", "wide", last, lamps, 0.9, LID)
for view in ("wide", "tall"):
    whole(f"{view}-shut", view, 0, dict(amber=0.5))
    whole(f"{view}-open", view, last, dict(amber=0.34))
webp(srgb(curve(exr(f"{src}/wide-00-empty.exr") * 0.8)), f"{dst}/empty.webp", 92)
json.dump(dict(w=LID[2], h=LID[3], screen=[[round(x - LID[0], 2), y] for x, y in out["wide"]["screen"][last]]), open(os.path.join(dst, "../../src/table/lid.json"), "w"))
print(f"{sum(e.stat().st_size for e in os.scandir(dst)) / 1e6:.2f} MB")
