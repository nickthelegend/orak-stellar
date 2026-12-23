// The agent in this browser: Claude picks its tool calls (through the bridge, which has the API key), the tools run here with the agent's
// own key, and the account's contract says what it may pay. Without an API key the same tools run in a fixed order, and the page says so.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useSyncExternalStore } from "react";
import { STELLAR_DEMO, ask, script, use, work, type Answer, type Offer, type Step, type Think } from "orak-stellar-agent";
import { LOCAL, api } from "../api";
import { agentHands, agentPaid } from "./store";

export interface Brain { ready: boolean; model: string; left: number; sites: string[] }
export type Line = { who: "you" | "agent" | "note"; text: string } | { who: "tool"; step: Step };
interface Talk { lines: Line[]; busy: boolean; by?: "claude" | "script"; turns?: number; usd?: number; error?: string }

let talk: Talk = { lines: [], busy: false };
/** The talk as Claude gets it. A long one costs more each time, so past this many characters it starts again, and the page says so. */
let talked: Parameters<Think>[0] = [];
const LONG = 25_000;
const subs = new Set<() => void>();
const set = (p: Partial<Talk>) => {
  talk = { ...talk, ...p };
  for (const f of subs) f();
};
const say = (l: Line) => set({ lines: [...talk.lines, l] });
export const useTalk = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => talk);
export const clearTalk = () => !talk.busy && ((talked = []), set({ lines: [], by: undefined, turns: undefined, usd: undefined, error: undefined }));

/** Other sites don't answer this page, so the bridge opens them. A copy of this site hosted elsewhere has no bridge: vercel.json forwards one
 *  address there, Stellar's own paid page. Either way the signed payment is passed on and can't be changed. */
const relay: typeof fetch = async (url, init) => {
  const payment = new Headers(init?.headers).get("PAYMENT-SIGNATURE") ?? undefined;
  if (!LOCAL) {
    const r = String(url) === STELLAR_DEMO ? await fetch("/x402/stellar.org", { headers: init?.headers, signal: AbortSignal.timeout(60_000) }) : undefined;
    if (!r || (!payment && r.status !== 402)) throw new Error("This copy of the site can’t reach that page."); // a host without the forward answers with this site
    return r;
  }
  const r = await api<{ status: number; headers: Record<string, string>; text: string }>("/api/agent/page", { method: "POST", body: JSON.stringify({ url: String(url), payment }) });
  return new Response([204, 205, 304].includes(r.status) ? null : r.text, { status: r.status, headers: r.headers });
};
/** What Stellar's own paid page asks for right now, and whom to pay. */
export const paidPage = async (): Promise<Offer | undefined> => {
  const got = await ask(STELLAR_DEMO, relay);
  return "offer" in got ? got.offer : undefined;
};

const site = (s: Step) => (s.input.url && URL.canParse(s.input.url) ? new URL(s.input.url).host : "a page");
const hand = async (tool: string, input: { url?: string }) => {
  const s = await use(tool, input, { ...agentHands(), get: relay });
  if (s.tx && s.price) await agentPaid(`The agent pays ${Number(s.price.units) / 1e7} ${s.price.asset} to ${site(s)}`, s.tx, !s.refused);
  return s;
};
const run = async (by: Talk["by"], first: Line[], f: () => Promise<Partial<Talk> & { says?: string }>) => {
  if (talk.busy) return;
  set({ lines: [...talk.lines, ...first], busy: true, by, error: undefined, turns: undefined, usd: undefined });
  try {
    const { says, ...rest } = await f();
    if (says) say({ who: "agent", text: says });
    set({ busy: false, ...rest });
  } catch (e) {
    set({ busy: false, error: (e as Error).message });
  }
};
const show = (step: Step) => say({ who: "tool", step });
const think: Think = (messages) => api<Answer>("/api/agent/think", { method: "POST", body: JSON.stringify({ messages }) });
export const give = (task: string) => {
  const long = JSON.stringify(talked).length > LONG, was = (talked = long ? [] : talked).length;
  return run("claude", [...(long ? [{ who: "note", text: "New conversation" } as const] : []), { who: "you", text: task }], () =>
    work(task, think, hand, show, undefined, talked).catch((e) => {
      if (talked.length === was + 1) talked.length = was; // it never got an answer
      throw e;
    }),
  );
};
export const runScript = () => run("script", [], async () => (await script(STELLAR_DEMO, hand, show), {}));
