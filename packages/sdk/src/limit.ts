// A key that may spend a little alone, up to the account's daily limit. What is over the limit goes on chain all the same, as a refusal,
// so that anybody can see it was refused. Which of the two it will be is the account's to say, at that moment: a page may have been
// open since yesterday. Copyright (c) 2026 Nivesh Gajengi. MIT License.

/** `submitRefused` was called for a proof that the account accepts. Nothing was sent. */
export class AcceptedError extends Error {
  constructor() {
    super("submitRefused: the account accepts this proof; use invokeAuthorized");
  }
}

/**
 * Pays `amount` if the account still allows it today, and puts the refusal on chain if it doesn't. `left` asks the account now, before
 * anybody is asked to sign, so a payment over the limit takes one approval and not two. The account can still change its mind in between
 * (its day ends, or another tab spent the rest): then the other way is taken, with a second approval.
 */
export async function payWithin<T extends { simulation: { ok: boolean } }>(amount: number, left: () => Promise<number>, pay: () => Promise<T>, refuse: () => Promise<T>): Promise<T> {
  if (Math.round((amount - (await left())) * 1e7) <= 0) {
    const out = await pay();
    if (out.simulation.ok) return out;
  }
  try {
    return await refuse();
  } catch (e) {
    if (e instanceof AcceptedError) return pay();
    throw e;
  }
}
