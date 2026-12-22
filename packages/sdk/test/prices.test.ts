// A new visitor's whole way through the app when storage costs 500, 1,500 and 4,000 XLM per KB for 30 days. The steps cost what
// Horizon says they were charged in the browser story of Dec 22 2026, against each other; the scale is testnet's simulation of
// an opening, 1,319.33 XLM when a KB cost 122.99. A simulation is about 15% over what is then charged, so this is the careful
// side. What the wallet does about it is decided by the app's own code. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { describe, expect, it } from "vitest";
import { EACH, FeeTooHighError, missing, topUpsFor } from "../src/index.js";

/** Storage's price that goes with these charges: opening costs what 10.727 KB cost for 30 days. */
const THEN = 652.6529886 / (1319.3262162 / 122.99);
const STEPS: [string, number][] = [
  ["Open an account", 652.6529886], ["Send 25 XLM", 0.0052326], ["Three attacks, refused", 0.0084774], ["Add a passkey", 19.6828659],
  ["Ask for a key swap", 619.8569067], ["Cancel it", 0.0050313], ["Ask again", 582.6865627], ["Finish the swap", 0.000438], ["Old key, refused", 0.003067], ["Send 5 XLM", 0.0053275],
];
const START = 9_999, ONE = Number(EACH) / 1e7;

/** Walks it as the app does: what is missing for a step is topped up first; a step out of reach shows a past run instead. The
 *  passkey is only there to start a key swap, so the page prices the swap before it offers either. */
function visit(price: number) {
  let has = START, used = 0;
  const rows: [string, number, string][] = [];
  const swap = (STEPS[4][1] * price) / THEN;
  for (const [name, then] of STEPS) {
    if (rows.some((r) => r[2] === "past run") && name !== "Send 5 XLM") continue;
    const cost = (then * price) / THEN;
    try {
      if (name === "Add a passkey") missing(swap, has, used);
      const n = topUpsFor(BigInt(Math.floor(missing(cost, has, used) * 1e7)), used)!;
      [used, has] = [used + n, has + n * ONE - cost];
      expect(has).toBeGreaterThan(0);
      rows.push([name, cost, n ? `${n} top-up${n > 1 ? "s" : ""}` : "yes"]);
    } catch (e) {
      if (!(e instanceof FeeTooHighError)) throw e;
      rows.push([name, cost, "past run"]);
    }
  }
  return { rows, used };
}
const said = (price: number) => Object.fromEntries(visit(price).rows.map(([name, cost, how]) => [name, `${cost < 1 ? "under 1" : Math.round(cost).toLocaleString("en-US")}, ${how}`]));

describe("a new visitor when storage is dear", () => {
  it("500 per KB: everything works, with one top-up", () => {
    expect(said(500)).toMatchObject({ "Open an account": "5,364, yes", "Add a passkey": "162, yes", "Ask for a key swap": "5,094, 1 top-up", "Ask again": "4,789, yes", "Send 5 XLM": "under 1, yes" });
    expect(visit(500)).toMatchObject({ used: 1, rows: { length: 10 } });
  });
  it("1,500 per KB: everything works, with all four", () => {
    expect(said(1500)).toMatchObject({ "Open an account": "16,091, 1 top-up", "Add a passkey": "485, yes", "Ask for a key swap": "15,282, 2 top-ups", "Ask again": "14,366, 1 top-up", "Send 5 XLM": "under 1, yes" });
    expect(visit(1500)).toMatchObject({ used: 4, rows: { length: 10 } });
  });
  it("4,000 per KB: opening, paying and the attacks work; the key swap shows a past one", () => {
    expect(said(4000)).toEqual({ "Open an account": "42,908, 4 top-ups", "Send 25 XLM": "under 1, yes", "Three attacks, refused": "under 1, yes", "Add a passkey": "1,294, past run", "Send 5 XLM": "under 1, yes" });
  });
  it("past about 4,660 per KB nobody can open one, and the page says so before the button", () => {
    expect(visit(4600).rows[0][2]).toBe("4 top-ups");
    expect(visit(4700).rows[0][2]).toBe("past run");
  });
  // Opening the treasury, straight after the account: both were charged within half a minute of each other on Dec 22 2026, 22:20 UTC
  // (9260a5ab..., 1.9676388 XLM; 9672bc85..., 5.3222122), so the treasury costs what 2.7 accounts do at any price.
  const treasury = (price: number) => {
    const open = (STEPS[0][1] * price) / THEN, first = topUpsFor(BigInt(Math.floor(missing(open, START, 0) * 1e7)))!;
    const cost = (open * 5.3222122) / 1.9676388, has = START + first * ONE - open;
    try {
      return { cost: Math.ceil(cost), topUps: first + topUpsFor(BigInt(Math.floor(missing(cost, has, first) * 1e7)), first)! };
    } catch (e) {
      if (!(e instanceof FeeTooHighError)) throw e;
      return { cost: Math.ceil(cost), says: e.message };
    }
  };
  it("the treasury: opens at 500 per KB with two top-ups; at 1,500 and 4,000 the page says it's too dear before anybody makes a key", () => {
    expect(treasury(500)).toEqual({ cost: 14_508, topUps: 2 });
    expect(treasury(1500)).toEqual({ cost: 43_524, says: "Testnet is too dear now: 43,524 XLM. We can get 33,904." });
    expect(treasury(4000)).toEqual({ cost: 116_062, says: "Testnet is too dear now: 116,062 XLM. We can get 7,086." });
    expect([1200, 1300].map((p) => "says" in treasury(p))).toEqual([false, true]); // the most it can cost
  });
  it("a wallet never asks for a top-up it doesn't need, and never past the limit", () => {
    expect(missing(5_000, 9_999, 0)).toBe(0);
    expect(missing(5_000, 4_900, 0)).toBeCloseTo(350); // the fee and 5% on top
    expect(missing(9_998, 9_997, 3)).toBeCloseTo(500.9);
    expect(() => missing(9_998, 9_997, 4)).toThrow("Testnet is too dear now: 9,998 XLM. We can get 9,997.");
    expect(missing(19_990, 9_999, 3)).toBeCloseTo(ONE); // no room for the whole margin: all that is left
  });
});
