"""The four whole pictures for a browser without WebGL, in both framings: python3 model/still.py
Made from the pictures the page already has, with the shader's own sums (apps/web/src/table/scene.ts): daylight plus the lamps that burn.
Copyright (c) 2026 Nivesh Gajengi. MIT License."""
import os, subprocess
import numpy as np
from PIL import Image

AT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../apps/web/public/table")
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)


def still(view, frame, name, day, amber=0.0, red=0.0):
    pic = Image.open(f"{AT}/{view}-{frame:02d}.webp").convert("RGB")
    lit = Image.open(f"{AT}/{view}-{frame:02d}-l.webp").convert("L")
    third = lit.width // 3
    lamp = lambda k, top: (np.asarray(lit.crop((k * third, 0, (k + 1) * third, lit.height)).resize(pic.size, Image.BICUBIC), np.float32) / 255) ** 3 * top
    c = lin(np.asarray(pic, np.float32) / 255) / 3 * day
    for k, top, on, tone in ((0, 24, amber, (1, 0.396, 0.052)), (1, 44, red, (1, 0.035, 0.019))):
        if on:
            c = c + lamp(k, top)[..., None] * on * np.array(tone, np.float32)
    m = c.max(axis=2, keepdims=True)
    y = np.where(m < 0.6, m, 0.6 + 0.4 * (1 - np.exp(-(m - 0.6) / 0.4)))
    pale = np.clip((m - 1) / 14, 0, 0.8)
    c = c * y / np.maximum(m, 1e-6) * (1 - pale) + y * np.array((1, 0.86, 0.66), np.float32) * pale
    out = srgb(c.clip(0, 1)) * 255 + np.random.default_rng(7).uniform(-0.5, 0.5, m.shape)
    to, png = f"{AT}/{view}-{name}.webp", f"{AT}/{view}-{name}.png"
    Image.fromarray(out.clip(0, 255).round().astype(np.uint8)).save(png)
    subprocess.run(["cwebp", "-quiet", "-m", "6", "-sharp_yuv", "-sns", "0", "-f", "15", "-q", "90", png, "-o", to], check=True)
    os.remove(png)


for view in ("wide", "tall"):
    still(view, 0, "shut", 1.2)
    still(view, 0, "ring", 1.0, amber=0.6)
    still(view, 32, "open", 1.25, amber=0.4)
    still(view, 32, "bad", 1.25, red=0.6)
