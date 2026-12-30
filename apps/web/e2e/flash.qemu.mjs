// Same installer as /flash, without a browser. No physical devices or network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Board } from "../src/flash/install.ts";
import { wire, serial, image, testImage, wallet } from "./flash-wire.mjs";

const used = await wallet(), blank = Buffer.alloc(image.length, 255);
for (const fault of ["chip", "checksum", "wallet", "pull", "md5", "success"]) {
  const before = fault === "md5" ? blank : used;
  const scope = {}, w = wire(before, fault, s => scope.receive(s));
  Object.assign(scope, w);
  // The MD5 case stops before reboot, so it can write the actual HW-951 download.
  const device = fault === "md5";
  const port = await serial(scope).requestPort(), board = new Board(port, device ? undefined : testImage);
  const stages = new Set(), progress = stage => stages.add(stage);
  const download = device ? readFileSync("public/orak/orak-hw-951.bin") : Buffer.from(image);
  if (fault === "checksum") download[0x10005] ^= 1;
  globalThis.fetch = async url => {
    assert.equal(url, device ? "/orak/orak-hw-951.bin" : testImage.file);
    return new Response(download);
  };
  try {
    if (fault === "chip") await assert.rejects(board.read(), /Wrong chip/);
    else {
      assert.equal(await board.read(), before === blank ? "empty" : "used");
      if (fault === "wallet") {
        for (const input of ["", "erase", "ERASE "]) await assert.rejects(board.install(input, progress), /type ERASE/);
        assert.equal(stages.size, 0);
      } else if (fault === "checksum") await assert.rejects(board.install("ERASE", progress), /checksum failed/);
      else if (fault === "pull") {
        await assert.rejects(board.install("ERASE", progress), /Cable disconnected/);
        assert.ok(!w.now().equals(before) && !w.now().equals(image));
        await assert.rejects(board.install("ERASE", progress), /Read the board/);
      } else if (fault === "md5") {
        await assert.rejects(board.install("ERASE", progress), /MD5 of file/);
        assert.ok(w.now().equals(download));
      } else {
        assert.equal(await board.install("ERASE", progress), testImage.fw);
        assert.deepEqual([...stages], ["download", "write", "verify", "hello"]);
        assert.equal(w.starts(), 1);
      }
    }
    if (fault !== "success") {
      assert.equal(w.starts(), 0);
      if (!["pull", "md5"].includes(fault)) assert.ok(w.now().equals(before));
    }
    console.log("PASS", fault);
  } finally { await board.close(); await w.close(); }
}
