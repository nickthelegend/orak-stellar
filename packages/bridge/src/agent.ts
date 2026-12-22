// What the agent in the web page can't do from a browser: ask Claude (the API key stays here) and open another site's page (sites don't
// answer pages of other sites). The agent's own key never comes here, and neither does a spending limit: the account's contract has it.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { MODEL } from "orak-stellar-agent";
import { SetupRequiredError, claude, hasKey } from "orak-stellar-agent/claude";

/** How many times this process may ask Claude. At Haiku's price and this length of talk, 40 times is under $0.10. */
const MOST = Number(process.env.ORAK_AGENT_CALLS ?? 40);
/** The sites it opens pages from: this is a relay for the agent, not for the whole web. */
const SITES = (process.env.ORAK_AGENT_SITES ?? "stellar.org").split(",").map((x) => x.trim()).filter(Boolean);
const refuse = (status: number, message: string) => Object.assign(new Error(message), { status });

let ai: ReturnType<typeof claude> | undefined;
export const agentStatus = () => ({ ready: hasKey(), model: MODEL, left: ai?.left() ?? MOST, sites: SITES });

export async function agentThink(body: { messages?: unknown }) {
  if (!Array.isArray(body.messages) || !body.messages.length) throw refuse(400, "nothing to answer");
  try {
    ai ??= claude(MOST);
    return await ai(body.messages);
  } catch (e) {
    throw refuse(e instanceof SetupRequiredError ? 503 : ((e as { status?: number }).status ?? 502), (e as Error).message.slice(0, 300));
  }
}

const HEADERS = ["content-type", "payment-required", "payment-response"];
/** One GET, with the agent's signed payment if it made one. Brings back the page and the headers that x402 speaks in. */
export async function agentPage(body: { url?: string; payment?: string }) {
  const url = URL.canParse(body.url ?? "") ? new URL(body.url!) : undefined;
  if (url?.protocol !== "https:" || url.port || !SITES.includes(url.hostname)) throw refuse(403, `This Orak's bridge opens pages from ${SITES.join(", ")} only.`);
  const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(60_000), headers: body.payment ? { "PAYMENT-SIGNATURE": body.payment } : {} }).catch((e) => {
    throw refuse(502, `${url.hostname} didn't answer: ${(e as Error).message}`);
  });
  return { status: r.status, headers: Object.fromEntries(HEADERS.flatMap((h) => (r.headers.has(h) ? [[h, r.headers.get(h)!]] : []))), text: (await r.text()).slice(0, 200_000) };
}
