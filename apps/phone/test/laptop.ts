// The other side for the app's unit tests: the real relay and the laptop's side as our website and extension have it, driven by one JSON
// line per wish on stdin. It checks both signatures with @noble, not with the Orak's own code.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import type { AddressInfo } from "node:net";
import { createInterface } from "node:readline";
import { ed25519 } from "@noble/curves/ed25519.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { Address, Networks, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { serve } from "../../../packages/relay/src/relay.ts";
import { Ring, RingLink, newCode, newPass, signLine, type RingPass } from "../../../packages/sdk/src/browser.ts";
import { ACCOUNT, XLM, preimage, transferInvocation } from "../../../packages/sdk/test/asks.ts";
import { SEP5_24, independentKeys } from "../../../packages/sdk/test/backup-words.ts";

const server = serve();
await new Promise<void>((done) => server.listen(Number(process.env.PORT ?? 0), "127.0.0.1", done));
const port = (server.address() as AddressInfo).port, url = `http://127.0.0.1:${port}/relay`;
const laptops = new Map<string, { pass: RingPass; ring: Ring; link: RingLink; keys?: { ed: Uint8Array; pq: Uint8Array } }>();
const TO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H", ctx = new TextEncoder().encode("orak-stellar/v1");
const until = async (what: () => unknown, ms = 15_000) => {
  for (const t0 = Date.now(); !what(); await new Promise((r) => setTimeout(r, 10))) if (Date.now() - t0 > ms) throw new Error("it never happened: " + what);
};
async function sit(pass: RingPass) {
  const ring = await Ring.start("laptop", pass, { url, waitMs: 500 }), link = new RingLink(ring);
  ring.on("fresh", () => void link.meet().catch(() => {}));
  return { pass, ring, link };
}
/** `what`: pay, harvest (a call nobody can put on a screen), mainnet, or bytes that are none */
function bytes(what: string, stroops: string) {
  if (what === "noise") return Uint8Array.from({ length: 90 }, (_, i) => (i * 37) & 255);
  const strange = new xdr.InvokeContractArgs({ contractAddress: new Address(XLM).toScAddress(), functionName: "harvest", args: [nativeToScVal(BigInt(stroops), { type: "i128" })] });
  const pre = preimage(what !== "harvest" ? transferInvocation(ACCOUNT, TO, BigInt(stroops)) : new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(strange), subInvocations: [] }));
  return what === "mainnet" ? Uint8Array.from([...pre.slice(0, 4), ...hash(Buffer.from(Networks.PUBLIC)), ...pre.slice(36)]) : pre;
}

const can: Record<string, (q: any) => Promise<unknown>> = {
  async open() {
    const code = newCode();
    laptops.set(code, await sit(await newPass(code)));
    return { code };
  },
  async met({ code }) {
    const l = laptops.get(code)!;
    await until(() => l.ring.sealed.ready);
    const hello = await l.link.getHello(), keys = await l.link.keys();
    l.keys = keys;
    return { hello, address: keys.address, mark: keys.pqFingerprint };
  },
  async state({ code, is }) {
    const { ring } = laptops.get(code)!;
    if (is) await until(() => ring.state === is, 20_000);
    return { state: ring.state };
  },
  /** asks, and says what the Orak read, or why it refused */
  async ask({ code, what = "pay", stroops = "100000000", claim }) {
    try {
      return await laptops.get(code)!.link.request(bytes(what, stroops), claim);
    } catch (e) {
      return { refused: (e as Error).message };
    }
  },
  async outcome({ code, id }) {
    const { link, keys } = laptops.get(code)!;
    try {
      const s = await link.outcome(id, 20_000);
      return { ed: ed25519.verify(s.ed, Uint8Array.from([...ctx, ...s.payload]), keys!.ed), pq: ml_dsa65.verify(s.pq, s.payload, keys!.pq, { context: ctx }), payload: Buffer.from(s.payload).toString("hex") };
    } catch (e) {
      return { failed: (e as Error).message };
    }
  },
  /** a line as somebody else would write it */
  async raw({ code, line, ms = 700 }) {
    const { ring } = laptops.get(code)!, heard: string[] = [], on = (l: string) => heard.push(l);
    ring.on("line", on);
    ring.write(line.endsWith("!") ? signLine(line.slice(0, -1)) : line);
    await new Promise((r) => setTimeout(r, ms));
    ring.off("line", on);
    return { heard };
  },
  /** its page starts anew, with what the browser kept */
  async reload({ code }) {
    const l = laptops.get(code)!;
    l.ring.stop();
    laptops.set(code, { ...(await sit(structuredClone(l.pass))), keys: l.keys });
    return {};
  },
  async leave({ code }) {
    await laptops.get(code)!.ring.close();
    return {};
  },
  /** nobody reaches the relay for a while; the rooms stay */
  async cut({ ms }) {
    server.closeAllConnections();
    server.close();
    setTimeout(() => server.listen(port, "127.0.0.1"), ms);
    return {};
  },
  async vector() {
    const k = independentKeys(SEP5_24);
    return { words: SEP5_24, address: k.address, pq: Buffer.from(k.pq.publicKey).toString("hex") };
  },
};

console.log(JSON.stringify({ url }));
createInterface({ input: process.stdin }).on("line", (l) => {
  const q = JSON.parse(l);
  can[q.do](q).then((x) => console.log(JSON.stringify({ n: q.n, ...(x as object) })), (e) => console.log(JSON.stringify({ n: q.n, error: String(e?.message ?? e) })));
}).on("close", () => process.exit(0));
