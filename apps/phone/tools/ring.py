# The bell as a file, for Android to play when the app isn't open: the same notes as apps/web/src/table/sound.ts, one period of 2.1 s.
# python3 tools/ring.py  ->  android/app/src/main/res/raw/ring.wav. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import math, os, struct, wave
RATE, LONG = 22050, 2.1
buf = [0.0] * int(RATE * LONG)
def note(hz, at, long, loud):
    for i in range(int(long * RATE)):
        t = i / RATE
        env = loud * t / 0.006 if t < 0.006 else loud if t < long * 0.6 else loud * (0.001 / loud) ** ((t - long * 0.6) / (long * 0.4))
        tri = 2 / math.pi * math.asin(math.sin(2 * math.pi * hz * t))
        k = int(at * RATE) + i
        if k < len(buf): buf[k] += env * tri
for start in (0.05, 0.52):
    for i in range(8): note(1175 if i % 2 else 932, start + i * 0.045, 0.05, 0.8)
# a small speaker behind plastic: the same band-pass, 1.5 kHz, Q 0.5
w = 2 * math.pi * 1500 / RATE; a = math.sin(w) / (2 * 0.5); a0 = 1 + a
b0, b2, a1, a2 = a / a0, -a / a0, -2 * math.cos(w) / a0, (1 - a) / a0
x1 = x2 = y1 = y2 = 0.0; out = []
for x in buf:
    y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2
    x2, x1, y2, y1 = x1, x, y1, y
    out.append(y)
top = max(map(abs, out))
path = os.path.join(os.path.dirname(__file__), "../android/app/src/main/res/raw/ring.wav")
with wave.open(path, "wb") as f:
    f.setnchannels(1); f.setsampwidth(2); f.setframerate(RATE)
    f.writeframes(b"".join(struct.pack("<h", int(v / top * 0.72 * 32767)) for v in out))
