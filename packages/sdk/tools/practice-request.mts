// Prints the landing page's practice request (apps/web/src/orak/practice.ts): a real Soroban authorization preimage for
// "25 XLM to Alice" on testnet whose expiry is ledger 1, so no signature over it can ever be used.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { xdr, hash, Address } from "@stellar/stellar-sdk";
import { TESTNET, addr, i128, toB64 } from "../src/browser.js";
const [from, to] = process.argv.slice(2);
const inv = new xdr.SorobanAuthorizedInvocation({
  function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
    new xdr.InvokeContractArgs({ contractAddress: new Address(TESTNET.xlmSac).toScAddress(), functionName: "transfer", args: [addr(from), addr(to), i128(250_000_000n)] }),
  ),
  subInvocations: [],
});
const p = xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
  new xdr.HashIdPreimageSorobanAuthorization({ networkId: hash(new TextEncoder().encode(TESTNET.passphrase) as any), nonce: 1n as any, signatureExpirationLedger: 1, invocation: inv }),
);
console.log(toB64(p.toXdr() as any));
