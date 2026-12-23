#!/usr/bin/env python3
# Stand-ins for a USB cable in front of Espressif QEMU, for phone-cable.qemu.ts. Copyright (c) 2026 Nivesh Gajengi. MIT License.
#   cable.py <uart port> <n> <file>          a serial port on this computer whose other end is QEMU's UART. It loses one byte in every n, and
#                                            keeps count in <file>. Prints the port's name
#   cable.py esptool <qmp port> <esptool>... the real esptool. A serial port made by a program has no reset line, so that is QEMU's own reset
import json, os, pty, select, socket, sys, tty

if sys.argv[1] == "esptool":
    if "default-reset" in sys.argv:
        q = socket.create_connection(("127.0.0.1", int(sys.argv[2]))).makefile("rw")
        q.readline()
        for c in ("qmp_capabilities", "system_reset"):
            q.write(json.dumps({"execute": c}) + "\n"); q.flush()
            while "return" not in json.loads(q.readline()): pass
    os.environ["ESPTOOL_STUB_VERSION"] = "1"  # the newer helper doesn't run in this QEMU
    os.execv(sys.argv[3], sys.argv[3:])

lose = int(sys.argv[2]); ours, theirs = pty.openpty(); tty.setraw(theirs)
print(os.ttyname(theirs), flush=True)
uart = socket.create_connection(("127.0.0.1", int(sys.argv[1]))); n = lost = 0
while True:
    for f in select.select([ours, uart], [], [])[0]:
        b = os.read(ours, 4096) if f is ours else uart.recv(4096)
        if not b: sys.exit()
        at = lose - 1 - n % lose  # the byte to lose, counted over both directions
        n += len(b)
        if at < len(b):
            b = b[:at] + b[at + 1:]; lost += 1
            open(sys.argv[3], "w").write(str(lost))
        uart.sendall(b) if f is ours else os.write(ours, b)
