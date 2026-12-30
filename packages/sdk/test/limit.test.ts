// A small payment that one key makes alone: paid, or refused on chain, by what the account says at that moment and never by what a page
// remembers. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { expect, it } from "vitest";
import { AcceptedError, payWithin } from "../src/limit.js";

const LANDED = { simulation: { ok: true } }, REFUSED = { simulation: { ok: false } };
/** Pays 46 XLM and notes what was done. `accepts`: what the account answers, each time a payment gets to it. */
const tried = async (left: number, accepts: boolean[], amount = 46) => {
  const did: string[] = [], says = () => accepts.shift()!;
  const out = await payWithin(
    amount,
    async () => (did.push("asked"), left),
    async () => (did.push("pay"), says() ? LANDED : REFUSED),
    async () => { did.push("refuse"); if (says()) throw new AcceptedError(); return REFUSED; },
  );
  return [did.join(" "), out === LANDED ? "landed" : "refused"];
};

it("asks the account first, then pays what it allows", async () => {
  expect(await tried(50, [true])).toEqual(["asked pay", "landed"]);
  expect(await tried(50 - 4.9999999, [true], 45.0000001)).toEqual(["asked pay", "landed"]); // to the last stroop
});
it("sends what is over the limit as a refusal, with one approval", async () => expect(await tried(45, [false])).toEqual(["asked refuse", "refused"]));
it("pays when the account accepts after all: its day ended in between", async () => expect(await tried(45, [true, true])).toEqual(["asked refuse pay", "landed"]));
it("refuses when the rest was spent in between, in another tab", async () => expect(await tried(50, [false, false])).toEqual(["asked pay refuse", "refused"]));
it("passes on any other error, and doesn't pay after it", async () => {
  let paid = false;
  await expect(payWithin(46, async () => 45, async () => ((paid = true), LANDED), async () => { throw new Error("closed"); })).rejects.toThrow("closed");
  await expect(payWithin(46, async () => { throw new Error("busy"); }, async () => ((paid = true), LANDED), async () => REFUSED)).rejects.toThrow("busy");
  expect(paid).toBe(false);
});
