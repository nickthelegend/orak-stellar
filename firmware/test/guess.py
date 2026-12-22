#!/usr/bin/env python3
"""How long the PIN holds once somebody has a copy of the flash: this tries every PIN on this computer, on all its cores.

  python3 firmware/test/guess.py <flash or vault file>    finds the PIN
  python3 firmware/test/guess.py --rounds 12000           no file: makes a record with a random PIN and finds that
  ... --for 60                                            only measures: stops after 60 seconds, found or not

The phone's counter isn't here, and that is the point (SECURITY.md). Copyright (c) 2026 Nivesh Gajengi. MIT License."""
import hashlib, hmac, multiprocessing as mp, os, secrets, struct, sys, time

RECORD, FROM, TAG, PIN = 0xD8, 16, 0x98, 1  # vault.c: struct record, its "rounds", its "tag", F_PIN


def right(pin, rec, rounds):
    key = hashlib.pbkdf2_hmac("sha512", b"%06d" % pin, rec[24:56], rounds, 64)
    return hmac.new(key[32:], rec[FROM:TAG], hashlib.sha512).digest()[:32] == rec[TAG : TAG + 32]


def work(first, step, rec, rounds, until, out):
    n = 0
    for pin in range(first, 1_000_000, step):
        if until and time.time() > until:
            break
        if right(pin, rec, rounds):
            out.put((pin, n + 1))
            return
        n += 1
    out.put((None, n))


def records(flash):
    at = flash.find(b"OVK1")
    while at >= 0:
        rec = flash[at : at + RECORD]
        if hashlib.sha256(rec[: TAG + 32]).digest() == rec[TAG + 32 :] and rec[8] & PIN:
            yield rec
        at = flash.find(b"OVK1", at + 1)


if __name__ == "__main__":
    limit = 0
    if "--for" in sys.argv:
        at = sys.argv.index("--for")
        limit = int(sys.argv[at + 1])
        del sys.argv[at : at + 2]
    if len(sys.argv) == 3 and sys.argv[1] == "--rounds":
        salt, rounds, pin = os.urandom(32), int(sys.argv[2]), secrets.randbelow(1_000_000)
        rec = bytearray(b"OVK1" + struct.pack("<IIII", 1, PIN, 0, rounds) + b"\1\x20\0\0" + salt + os.urandom(96) + bytes(64))
        key = hashlib.pbkdf2_hmac("sha512", b"%06d" % pin, salt, rounds, 64)
        rec[TAG : TAG + 32] = hmac.new(key[32:], rec[FROM:TAG], hashlib.sha512).digest()[:32]
        rec[TAG + 32 :] = hashlib.sha256(rec[: TAG + 32]).digest()
        flash = bytes(rec)
    else:
        flash = open(sys.argv[1], "rb").read()
    rec = next(records(flash), None)
    if rec is None:
        sys.exit("no record with a PIN in there")
    rounds, cores = struct.unpack_from("<I", rec, FROM)[0], os.cpu_count()
    out, t0 = mp.Queue(), time.time()
    until = limit and t0 + limit
    ps = [mp.Process(target=work, args=(i, cores, rec, rounds, until, out), daemon=True) for i in range(cores)]
    for p in ps:
        p.start()
    found, missed = None, 0
    for _ in ps:
        pin, n = out.get()
        missed += n
        if pin is not None:
            found = pin
            break
    took = time.time() - t0
    for p in ps:
        p.terminate()
    if found is None and limit:
        print(f"{rounds:,} rounds, {cores} cores: {missed:,} tries in {took:.0f} s, {missed / took:,.0f} a second. "
              f"All million: {1e6 / (missed / took) / 60:.0f} min")
        sys.exit(0)
    if found is None:
        sys.exit("none of the million opens it")
    tried = (found // cores + 1) * cores
    print(f"{rounds:,} rounds, {cores} cores: the PIN {found:06d} after {tried:,} tries in {took:.0f} s, "
          f"{tried / took:,.0f} a second. All million: {1e6 / (tried / took) / 60:.0f} min")
