// One ask for a signature, from the site's bytes to the Orak's answer: read, shown, asked, checked. It ends in what the site gets or in why it
// gets nothing; there is no third way out. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { OrakError, fromB64, isBusy, toB64 } from "orak-stellar-sdk/browser";
import { chain } from "./account";
import { note, type Asked, type Orak } from "./db";
import type { OpenAsk } from "./desk";
import type { Far } from "./far";
import { Wont, agrees, checkNetwork, readEntry, readTransaction, type Reading, type Whole } from "./read";
import { asked as shownBytes, complete } from "./whole";

export type SignAsk = OpenAsk & { q: { t: "entry" | "transaction" } };
/** The bytes for the Orak, and what they say. */
export interface Ready { entry: string; reading: Reading; whole?: Whole; from: number }
/** Why it ended without a signature. `code`: SEP-43's, for the site. `bad`: somebody tried something. */
export class No extends Error {
  constructor(readonly code: -1 | -2 | -3 | -4, message: string, readonly line: string, readonly end: "no" | "wont" = "no") {
    super(message);
  }
}
/** An approval that is good for longer than a day could be used long after anybody remembers it. */
const DAY = 17_280;
const offline = () => new No(-2, "Testnet doesn't answer. Nothing was signed.", "Testnet doesn’t answer.");
const down = (e: unknown) => /Failed to fetch|NetworkError|Load failed/i.test((e as Error)?.message ?? "") || isBusy(e as Error);

/** Reads what a site asks. Throws No, before any Orak hears of it. */
export async function ready(ask: SignAsk, account: string): Promise<Ready> {
  const q = ask.q;
  try {
    checkNetwork(q.network);
    const whole = q.t === "transaction" ? readTransaction(q.xdr, account) : undefined;
    if (q.t === "entry") readEntry(q.entry, account); // before anything is looked up
    const from = (await chain.getLatestLedger()).sequence;
    const entry = q.t === "entry" ? q.entry : (await shownBytes(chain, whole!)).entry, reading = readEntry(entry, account);
    if (reading.until <= from) throw new Wont("its time is over", "It came too late.");
    if (reading.until > from + DAY) throw new Wont("it would stay good for more than a day", "It would stay good too long.");
    return { entry, reading, whole, from };
  } catch (e) {
    if (e instanceof Wont) throw new No(-3, e.message, e.line, "wont");
    throw down(e) ? offline() : e;
  }
}

/** Asks the Orak and hands back what the site gets, in base64 XDR. Throws No. */
export async function answer(ask: SignAsk, r: Ready, orak: Orak, far: Far): Promise<string> {
  if (far.keys && (far.keys.address !== orak.address || toB64(far.keys.pq) !== orak.pq)) throw new No(-1, "Another Orak answered. Nothing was signed.", "That’s another Orak.");
  try {
    const signature = await far.approve(orak, fromB64(r.entry), new URL(ask.origin).host, (review) => {
      if (!agrees(r.reading, review)) throw new No(-1, "The Orak read something else. Nothing was signed.", "Your Orak read something else.", "wont");
    });
    return r.whole ? await complete(chain, r.whole, r.reading.until, signature) : toB64(signature.toXdr());
  } catch (e) {
    far.forget();
    if (e instanceof No) throw e;
    if (e instanceof OrakError && e.kind === "rejected") throw new No(-4, "Rejected on the Orak.", "Rejected.");
    if (e instanceof OrakError && e.kind === "refused") throw new No(-3, e.message, `Your Orak won’t sign this.`, "wont");
    if (e instanceof OrakError && e.kind === "timeout") throw new No(-4, "Nobody answered on the Orak in time.", "Nobody answered in time.");
    if (down(e)) throw offline();
    const m = (e as Error).message;
    throw new No(-1, `${m.replace(/\.$/, "")}.`, m.length > 60 ? "That didn’t work." : m);
  }
}

/** Writes an ask down, whatever came of it. */
export const keep = (ask: SignAsk, account: string, r: Ready | undefined, end: Asked["end"], why?: string) =>
  note({ id: ask.id, at: ask.at, site: ask.origin, account, ...(r && { kind: r.reading.kind, amount: r.reading.amount, asset: r.reading.asset, to: r.reading.to, get: r.reading.get, getAsset: r.reading.getAsset, nonce: r.reading.nonce, from: r.from, until: r.reading.until }), end, why });
