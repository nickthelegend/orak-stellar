#!/usr/bin/env python3
"""The model as built (model/orak-flip.glb) -> the one the site loads: without the grain pictures, which the site's own
plastic replaces (apps/web/src/orak/phone/milk.ts), and with meshopt compression. three.js ships that decoder, so the
site serves it itself. Needs Node (npx fetches the gltf-transform command line).
Run: python3 model/ship.py
Copyright (c) 2026 Nivesh Gajengi. MIT License."""
import json, os, struct, subprocess, tempfile
from pathlib import Path

here = Path(__file__).resolve().parent
out = here.parent / "apps/web/public/orak/orak-flip.glb"
b = (here / "orak-flip.glb").read_bytes()
n = struct.unpack("<I", b[12:16])[0]
j = json.loads(b[20:20 + n])
for m in j["materials"]:
    if m["name"] in ("Frost", "FrostHinge", "KeypadPanel"):
        m.pop("normalTexture", None)
        m["pbrMetallicRoughness"].pop("baseColorTexture", None)
t = json.dumps(j, separators=(",", ":")).encode()
t += b" " * (-len(t) % 4)
body = struct.pack("<I4s", len(t), b"JSON") + t + b[20 + n:]
cli = ["npx", "--yes", "@gltf-transform/cli@4.2.1"]
with tempfile.TemporaryDirectory() as d:
    a, p, c = (os.path.join(d, x) for x in ("a.glb", "p.glb", "c.glb"))
    Path(a).write_bytes(b[:8] + struct.pack("<I", 12 + len(body)) + body)
    subprocess.run([*cli, "prune", a, p], check=True)
    subprocess.run([*cli, "dedup", p, c], check=True)
    subprocess.run([*cli, "meshopt", c, str(out), "--level", "medium", "--quantize-position", "14"], check=True)
print(f"{len(b)} -> {out.stat().st_size} bytes")
