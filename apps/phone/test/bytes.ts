// What a laptop may send for signing: a payment, a call that no screen can show, a payment on the network with real money, or noise.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address, Networks, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { ACCOUNT, XLM, preimage, transferInvocation } from "../../../packages/sdk/test/asks.ts";

export const TO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
export function bytes(what: "pay" | "harvest" | "mainnet" | "noise", stroops = "100000000"): Uint8Array {
  if (what === "noise") return Uint8Array.from({ length: 90 }, (_, i) => (i * 37) & 255);
  const strange = new xdr.InvokeContractArgs({ contractAddress: new Address(XLM).toScAddress(), functionName: "harvest", args: [nativeToScVal(BigInt(stroops), { type: "i128" })] });
  const pre = preimage(what !== "harvest" ? transferInvocation(ACCOUNT, TO, BigInt(stroops)) : new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(strange), subInvocations: [] }));
  return what === "mainnet" ? Uint8Array.from([...pre.slice(0, 4), ...hash(Buffer.from(Networks.PUBLIC)), ...pre.slice(36)]) : pre;
}
