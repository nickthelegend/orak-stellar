#!/usr/bin/env python3
"""Orak Stellar day-1 gate: pull the device's key and signature out of a GATE log.

Usage: gate_log.py <serial-log> <out-dir>
Writes pk.bin, msg.bin, ctx.bin and sig_ctx.bin (the last hedged signature the
device made) for the Soroban test:
  ORAK_DEVICE_VECTORS=<out-dir> spikes/verify/run.sh --ignored device
and prints the GATE summary lines. Fails if the run did not end in "GATE DONE ok".
Copyright (c) 2026 Nivesh Gajengi. MIT licence.
"""
import os
import re
import sys

log, out = sys.argv[1], sys.argv[2]
text = open(log, encoding="utf-8", errors="replace").read()
if "GATE DONE ok" not in text:
    sys.exit(f"gate_log: {log} does not end in 'GATE DONE ok' (the run failed or is incomplete)")
os.makedirs(out, exist_ok=True)
for name, fn in [("pk_hex", "pk.bin"), ("msg_hex", "msg.bin"), ("ctx_hex", "ctx.bin"), ("sig_ctx_hex", "sig_ctx.bin")]:
    m = re.findall(rf"^GATE {name} ([0-9a-f]+)\s*$", text, re.M)
    if not m:
        sys.exit(f"gate_log: no '{name}' line in {log}")
    open(os.path.join(out, fn), "wb").write(bytes.fromhex(m[-1]))
for line in text.splitlines():
    if line.startswith("GATE ") and not re.match(r"GATE (sign i=|\w+_hex )", line):
        print(line)
print(f"wrote {out}/{{pk,msg,ctx,sig_ctx}}.bin")
