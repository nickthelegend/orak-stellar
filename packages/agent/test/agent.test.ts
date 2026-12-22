// The loop around Claude, and the script without it. Claude's answers here are written by hand in the shape the API documents, to test what
// this code does with them; they are not Claude, and nothing is paid. The real thing: test/x402.testnet.ts and test/agent.testnet.ts.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TOOLS, script, work, type Answer, type Step } from "../src/agent.js";
import { SetupRequiredError, claude } from "../src/claude.js";
import { ask } from "../src/x402.js";

const step = (tool: string, input: { url?: string }, ok = true): Step => ({ tool, input, ok, says: ok ? "done" : "The account refused" });
const says = (text: string, stop: Answer["stop_reason"] = "end_turn"): Answer => ({ content: [{ type: "text", text, citations: null }], stop_reason: stop, usage: { input_tokens: 1000, output_tokens: 100 } });
const calls = (n: number, stop: Answer["stop_reason"] = "tool_use"): Answer => ({
  content: Array.from({ length: n }, (_, i) => ({ type: "tool_use", id: `t${i}`, name: "pay_for_page", input: { url: "https://example.org/" }, caller: { type: "direct" } }) as never),
  stop_reason: stop, usage: { input_tokens: 1000, output_tokens: 100 },
});

describe("the loop", () => {
  it("runs what Claude asks for, one at a time, and answers all of it in one message", async () => {
    const seen: string[] = [], sent: any[] = [];
    let running = 0;
    const answers = [calls(2), says("Read it.")];
    const d = await work("Read it", async (m) => (sent.push(structuredClone(m)), answers.shift()!), async (t, i) => {
      expect(++running).toBe(1);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      seen.push(t);
      return step(t, i, seen.length === 1);
    });
    expect(d).toMatchObject({ says: "Read it.", turns: 2, tokens: { in: 2000, out: 200 } });
    expect(d.usd).toBeCloseTo(0.0003, 8);
    expect(seen).toHaveLength(2);
    const last = sent[1].at(-1);
    expect(last.role).toBe("user");
    expect(last.content.map((c: any) => [c.tool_use_id, c.is_error])).toEqual([["t0", false], ["t1", true]]);
  });
  it("goes on with the talk so far, and only ever adds to it", async () => {
    const talk: any[] = [], answers = [calls(1), says("One."), says("Two.")], seen: string[] = [];
    const think = async (m: any[]) => (seen.push(JSON.stringify(m).slice(0, -1)), answers.shift()!);
    await work("First", think, async (t, i) => step(t, i), undefined, 8, talk);
    await work("Second", think, async (t, i) => step(t, i), undefined, 8, talk);
    expect(talk.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user", "assistant"]);
    for (let i = 1; i < seen.length; i++) expect(seen[i].startsWith(seen[i - 1])).toBe(true);
  });
  it("stops at the most turns it may take", async () => {
    let n = 0;
    const d = await work("Go on forever", async () => (n++, calls(1)), async (t, i) => step(t, i), undefined, 3);
    expect([n, d.turns, d.steps.length]).toEqual([3, 3, 3]);
    expect(d.says).toMatch(/stopped after 3 turns/);
  });
  it.each(["max_tokens", "refusal", "pause_turn"] as const)("pays for nothing when an answer ends with %s", async (stop) => {
    const d = await work("Pay", async () => calls(2, stop), async () => { throw new Error("a call was run"); });
    expect(d.steps).toEqual([]);
    expect(d.says).toMatch(stop === "refusal" ? /declined/ : /stopped early/);
  });
});

describe("without Claude", () => {
  it("says Setup required, and never asks anybody", () => {
    const had = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      expect(() => claude(1)).toThrow(SetupRequiredError);
      expect(() => claude(1)).toThrow("Setup required: ANTHROPIC_API_KEY");
    } finally {
      if (had !== undefined) process.env.ANTHROPIC_API_KEY = had;
    }
  });
  it("the script pays until a payment is refused", async () => {
    let paid = 0;
    const steps = await script("https://example.org/", async (t, i) => step(t, i, t !== "pay_for_page" || ++paid < 3));
    expect(steps.map((s) => s.tool)).toEqual(["see_allowance", "open_page", "pay_for_page", "pay_for_page", "pay_for_page"]);
    expect(steps.at(-1)!.ok).toBe(false);
  });
});

it("Claude's tools are strict: every field named, nothing else let in", () => {
  for (const t of TOOLS) {
    expect(t.strict).toBe(true);
    const s = t.input_schema as any;
    expect(s.additionalProperties).toBe(false);
    expect(s.required).toEqual(Object.keys(s.properties));
  }
});

describe("opening a page, over real HTTP", () => {
  let srv: http.Server, at = "";
  beforeAll(() => new Promise<void>((up) => {
    srv = http.createServer((q, r) => (q.url === "/free" ? r.writeHead(200, { "content-type": "text/plain" }).end("hello") : r.writeHead(402).end("pay me")));
    srv.listen(0, "127.0.0.1", () => ((at = `http://127.0.0.1:${(srv.address() as any).port}`), up()));
  }));
  afterAll(() => void srv.close());
  it("a free page is just the page", async () => expect(await ask(`${at}/free`)).toEqual({ page: { status: 200, type: "text/plain", text: "hello" } }));
  it("a 402 that doesn't say how to pay is an error, not a price", async () => expect(ask(`${at}/paid`)).rejects.toThrow(/doesn't say how/));
});
