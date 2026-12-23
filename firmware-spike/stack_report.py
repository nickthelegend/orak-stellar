#!/usr/bin/env python3
"""Orak Stellar day-1 gate: worst-case stack, static RAM and flash of the ML-DSA spike.

Usage: stack_report.py <arduino-build-path> <level>

Reads what GCC wrote during the ESP32 build (-fstack-usage, -fcallgraph-info=su):
  sketch/*.ci   call graph with each function's frame size
and the linked ELF (xtensa nm / size). Prints, for each entry point, the deepest
call chain and its total. Calls into precompiled code (newlib, ESP-IDF) have no
frame data; they are listed as "unknown" and counted as 0, never guessed.
Copyright (c) 2026 Nivesh Gajengi. MIT licence.
"""
import glob
import os
import re
import subprocess
import sys

def tools():
    """The ESP32 core's own binutils, wherever arduino-cli keeps them (ORAK_XTENSA_BIN: somewhere else)."""
    data = subprocess.run(["arduino-cli", "config", "get", "directories.data"], capture_output=True, text=True, check=True).stdout.strip()
    found = sorted(glob.glob(os.path.join(data, "packages/esp32/tools/esp-x32/*/bin")))
    if not found:
        sys.exit("Setup required: arduino-cli core install esp32:esp32@3.3.10")
    return found[-1]


TOOLS = os.environ.get("ORAK_XTENSA_BIN") or tools()
NM = os.path.join(TOOLS, "xtensa-esp32-elf-nm")
SIZE = os.path.join(TOOLS, "xtensa-esp32-elf-size")

# MLD_TOTAL_ALLOC_* with MLD_CONFIG_REDUCE_RAM (mldsa-native dc29c50, mldsa_native.h)
UPSTREAM_ALLOC = {
    44: {"keypair": 7488, "sign": 9792, "verify": 9120},
    65: {"keypair": 8512, "sign": 11872, "verify": 10208},
}
SIZES = {44: (1312, 2560, 2420), 65: (1952, 4032, 3309)}  # pk, sk, sig

NODE = re.compile(r'^node: \{ title: "([^"]+)" label: "([^"]*)"(.*)\}$')
EDGE = re.compile(r'^edge: \{ sourcename: "([^"]+)" targetname: "([^"]+)"')


def bare(title):
    # local nodes are "<path>:<symbol>", external ones are just "<symbol>"
    return title.rsplit(":", 1)[-1] if "/" in title else title


def load(build):
    frames, quals, edges = {}, {}, {}
    for ci in sorted(glob.glob(os.path.join(build, "sketch", "*.ci"))):
        for line in open(ci, encoding="utf-8", errors="replace"):
            m = NODE.match(line.strip())
            if m:
                name = bare(m.group(1))
                st = re.search(r"\\n(\d+) bytes \(([^)]*)\)", m.group(2))
                if st:
                    if name in frames and frames[name] != int(st.group(1)):
                        sys.exit(f"stack_report: two different functions named {name}")
                    frames[name] = int(st.group(1))
                    quals[name] = st.group(2)
                continue
            m = EDGE.match(line.strip())
            if m:
                edges.setdefault(bare(m.group(1)), set()).add(bare(m.group(2)))
    return frames, quals, edges


def worst(fn, frames, edges, memo, stack=()):
    if fn in stack:
        sys.exit(f"stack_report: recursion through {fn}: {' -> '.join(stack + (fn,))}")
    if fn in memo:
        return memo[fn]
    own = frames.get(fn, 0)
    best, path = 0, []
    for callee in sorted(edges.get(fn, ())):
        t, p = worst(callee, frames, edges, memo, stack + (fn,))
        if t > best:
            best, path = t, p
    memo[fn] = (own + best, [fn] + path)
    return memo[fn]


def unknown_reachable(fn, frames, edges, seen=None):
    seen = set() if seen is None else seen
    if fn in seen:
        return set()
    seen.add(fn)
    out = set() if fn in frames else {fn}
    for c in edges.get(fn, ()):
        out |= unknown_reachable(c, frames, edges, seen)
    return out


def static_and_flash(build):
    elf = glob.glob(os.path.join(build, "*.elf"))[0]
    obj = os.path.join(build, "sketch", "mldsa_unit.c.o")
    sec = subprocess.run([SIZE, "-A", elf], capture_output=True, text=True, check=True).stdout
    sizes = {}
    for line in sec.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[1].isdigit():
            sizes[parts[0]] = int(parts[1])
    dram = sizes.get(".dram0.data", 0) + sizes.get(".dram0.bss", 0)
    # mldsa-native's own symbols in the final image
    objsyms = subprocess.run([NM, obj], capture_output=True, text=True, check=True).stdout
    names = {l.split()[-1] for l in objsyms.splitlines() if len(l.split()) == 3}
    elfsyms = subprocess.run([NM, "-S", elf], capture_output=True, text=True, check=True).stdout
    # Classify by address, not by nm's letter: ESP32 const data sits in
    # flash-mapped DROM (0x3F40_0000..) even when nm calls it "d".
    code = data = iram = 0
    for l in elfsyms.splitlines():
        p = l.split()
        if len(p) == 4 and p[3] in names:
            a, n = int(p[0], 16), int(p[1], 16)
            if 0x3FFAE000 <= a < 0x40000000:
                data += n  # DRAM
            elif 0x40070000 <= a < 0x400C0000:
                iram += n  # IRAM
            else:
                code += n  # flash (IROM / DROM)
    static_and_flash.iram = iram
    return dram, sizes, code, data


def main():
    build, level = sys.argv[1], int(sys.argv[2])
    frames, quals, edges = load(build)
    memo = {}
    print(f"# ML-DSA-{level} on ESP32 (xtensa-esp32-elf-gcc 14.2, Arduino -Os), build {os.path.relpath(build, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))}")
    print()
    print("## Worst-case stack per entry point (frames from -fstack-usage / -fcallgraph-info)")
    entries = [
        ("keygen from xi", "orak_mldsa_keypair_internal"),
        ("sign (Sign_internal)", "orak_mldsa_signature_internal"),
        ("verify", "orak_mldsa_verify"),
        ("sketch: sign_with (prefix + Sign_internal)", "_ZL9sign_withPhPKhS1_jS1_"),
        ("sketch: whole signing task", "_ZL9sign_taskPv"),
    ]
    for label, fn in entries:
        if fn not in frames:
            print(f"- {label}: {fn} not in the call graph (not measured)")
            continue
        total, path = worst(fn, frames, edges, memo)
        dyn = [f for f in path if quals.get(f, "static") != "static"]
        unk = sorted(unknown_reachable(fn, frames, edges))
        print(f"- **{label}: {total} bytes**")
        print("  - chain: " + " -> ".join(f"{f} ({frames[f]})" if f in frames else f"{f} (unknown)" for f in path))
        if dyn:
            print(f"  - dynamic frames on the chain: {', '.join(dyn)}")
        print(f"  - precompiled callees reachable, counted as 0: {', '.join(unk) if unk else 'none'}")
    print()
    pk, sk, sig = SIZES[level]
    up = UPSTREAM_ALLOC[level]
    print("## Heap buffers the caller holds while signing")
    print(f"- pk {pk} + sk {sk} + sig {sig} = {pk + sk + sig} bytes")
    print(f"- upstream MLD_TOTAL_ALLOC (REDUCE_RAM, on the stack here): keypair {up['keypair']}, sign {up['sign']}, verify {up['verify']}")
    print()
    dram, sizes, code, data = static_and_flash(build)
    print("## Static RAM and flash")
    print(f"- whole spike image: .dram0.data {sizes.get('.dram0.data', 0)} + .dram0.bss {sizes.get('.dram0.bss', 0)} = {dram} bytes static DRAM")
    print(f"- mldsa-native's own symbols in the linked image: {code} bytes in flash (code + const tables), "
          f"{data} bytes of static DRAM, {static_and_flash.iram} bytes of IRAM")


if __name__ == "__main__":
    main()
