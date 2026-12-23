// What the tests ask an Orak to sign, and the words they give it. Nothing here needs vitest, so the QEMU scripts use it too.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address, StrKey, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { TESTNET } from "../src/index.js";

// A public test vector: BIP39's all-"abandon" phrase.
export const ABANDON = [...Array(23).fill("abandon"), "art"].join(" ");

/** What a site asks an Orak to sign: an authorization for a call, as the bytes that are hashed. */
export const XLM: string = TESTNET.xlmSac;

export function transferInvocation(from: string, to: string, stroops: bigint, token = XLM) {
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: new Address(token).toScAddress(),
        functionName: "transfer",
        args: [new Address(from).toScVal(), new Address(to).toScVal(), nativeToScVal(stroops, { type: "i128" })],
      }),
    ),
    subInvocations: [],
  });
}
export const ACCOUNT = StrKey.encodeContract(Buffer.alloc(32, 7));
export function preimage(inv: xdr.SorobanAuthorizedInvocation, withAddress = true) {
  const networkId = hash(Buffer.from(TESTNET.passphrase));
  const p = withAddress
    ? xdr.HashIdPreimage.envelopeTypeSorobanAuthorizationWithAddress(
        new xdr.HashIdPreimageSorobanAuthorizationWithAddress({
          networkId,
          nonce: 42n,
          signatureExpirationLedger: 6_300_000,
          address: new Address(ACCOUNT).toScAddress(),
          invocation: inv,
        }),
      )
    : xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
        new xdr.HashIdPreimageSorobanAuthorization({ networkId, nonce: 42n, signatureExpirationLedger: 6_300_000, invocation: inv }),
      );
  return p.toXdr() as Uint8Array;
}
