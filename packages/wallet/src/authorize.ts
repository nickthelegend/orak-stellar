// Puts what a contract account answers into its authorization entry. Stellar's SDK does that by itself for ed25519 keys only and takes a
// function like this one for the rest:
//
//   await tx.signAuthEntries({ address, signAuthEntry: kit.signAuthEntry, authorizeEntry: authorizeContract });
//
// The same goes for x402's Stellar client: `authorizeEntry` beside `address` and `signAuthEntry` in its signer (since December 7, 2026).
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { authorizeEntry, xdr } from "@stellar/stellar-sdk";

export const authorizeContract: typeof authorizeEntry = (entry, signer, until, network, forAddress) =>
  authorizeEntry(
    entry,
    async (preimage, payload) => {
      if (typeof signer !== "function") throw new Error("a contract account signs through its wallet, not with a keypair");
      const got = await signer(preimage, payload);
      if (!(got instanceof Uint8Array)) throw new Error("the wallet didn’t answer with a signature for a contract account");
      return { signatureScVal: xdr.ScVal.fromXdr(got) };
    },
    until,
    network,
    forAddress,
  );
