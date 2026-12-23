// Prints the landing page's practice request (apps/web/src/orak/practice.ts): a real Soroban authorization preimage for
// a payment on testnet, from an account that was never opened. `tsx tools/practice-request.mts <from> <to> <XLM>`
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { xdr, hash, Address } from "@stellar/stellar-sdk";
import { TESTNET, addr, i128, toB64 } from "../src/browser.js";
const [from, to, xlm] = process.argv.slice(2);
const inv = new xdr.SorobanAuthorizedInvocation({
  function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
    new xdr.InvokeContractArgs({ contractAddress: new Address(TESTNET.xlmSac).toScAddress(), functionName: "transfer", args: [addr(from), addr(to), i128(BigInt(xlm) * 10_000_000n)] }),
  ),
  subInvocations: [],
});
const p = xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
  new xdr.HashIdPreimageSorobanAuthorization({ networkId: hash(new TextEncoder().encode(TESTNET.passphrase) as any), nonce: 1n as any, signatureExpirationLedger: 1, invocation: inv }),
);
console.log(toB64(p.toXdr() as any));
