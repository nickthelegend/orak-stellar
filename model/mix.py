"""Adds scene.py's passes up the way the page's shader does, to look at one still: <Blender>/python3 mix.py <folder> <view-frame> out.png [amber red screen] [screen.png]"""
import json, os, subprocess, sys
import numpy as np

def exr(p):
    """Linear light, nothing clipped (ffmpeg's reader stops at 1.0). OpenImageIO comes with Blender's own Python."""
    import OpenImageIO as oiio
    f = oiio.ImageInput.open(p)
    a = np.asarray(f.read_image("float")).reshape(f.spec().height, f.spec().width, -1)[:, :, :3].astype(np.float64)
    f.close()
    return a

def curve(x):
    """Straight up to 0.6, then a shoulder; what is very bright goes pale instead of flat."""
    m = x.max(axis=2, keepdims=True)
    y = np.where(m < 0.6, m, 0.6 + 0.4 * (1 - np.exp(-(m - 0.6) / 0.4)))
    c = x * y / np.maximum(m, 1e-6)
    pale = np.clip((m - 1.0) / 14.0, 0, 0.8)
    return np.clip(c * (1 - pale) + y * np.array([1.0, 0.86, 0.66]) * pale, 0, 1)

srgb = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055)

if __name__ == "__main__":
    d, name, out = sys.argv[1:4]
    k = [float(v) for v in sys.argv[4:7]] or [1, 0, 0]
    x = exr(f"{d}/{name}-day.exr")
    for w, v in zip(("amber", "red", "screen"), k):
        if v and os.path.exists(f"{d}/{name}-{w}.exr"):
            x = x + v * exr(f"{d}/{name}-{w}.exr")
    img = (srgb(curve(x)) * 255 + np.random.default_rng(1).uniform(-0.5, 0.5, x.shape)).clip(0, 255).round().astype(np.uint8)
    h, w = img.shape[:2]
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-i", "-", out], input=img.tobytes(), check=True)
