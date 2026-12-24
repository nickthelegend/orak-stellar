// Testnet's server turns a simulation away while it has too many of them: "preflight queue full; retry later". Asked again a moment
// later, it answers. A simulation signs nothing and sends nothing, so asking twice is safe; sending is never repeated here.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { rpc } from "@stellar/stellar-sdk";

const FULL = /queue full|retry later/i, HTTP = /status code (429|502|503|504)\b/i;
/** An error that was thrown: the server's own words, or the HTTP status that stands for them. A bare number never counts: a contract's
 *  refusal, "Error(Contract, #503)", is an answer. */
export const isBusy = (e: unknown) => [FULL, HTTP].some((x) => x.test(String((e as Error)?.message ?? e)));

/** The library's server, with patience for simulations: up to five tries, about eight seconds. */
export class PatientServer extends rpc.Server {
  /** how long before each new try, in milliseconds */
  waits = [500, 1000, 2000, 4000];
  override async simulateTransaction(...a: Parameters<rpc.Server["simulateTransaction"]>) {
    for (const ms of this.waits) {
      try {
        const r = await super.simulateTransaction(...a);
        if (!rpc.Api.isSimulationError(r) || !FULL.test(r.error)) return r; // what a simulation answers is a refusal, unless it says these words
      } catch (e) {
        if (!isBusy(e)) throw e;
      }
      await new Promise((f) => setTimeout(f, ms));
    }
    return super.simulateTransaction(...a);
  }
}
