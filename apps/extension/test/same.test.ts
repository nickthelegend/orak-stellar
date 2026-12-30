// The extension's reading beside the firmware's own, on the same bytes: whatever the extension lets through, the Orak reads as the same amount,
// token and address. Whatever the Orak refuses never got that far. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Account, Address, Keypair, MuxedAccount, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { SOROSWAP_ROUTER, TESTNET } from "orak-stellar-sdk";
import { describe, expect, it } from "vitest";
import { ACCOUNT, deviceOf, preimage, transferInvocation } from "../../../packages/sdk/test/hands.js";
import { agrees, readEntry } from "../src/read";

const TO = Keypair.random().publicKey(), SHOP = StrKey.encodeContract(new Uint8Array(32).fill(5));
const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" }), adr = (a: string) => new Address(a).toScVal();
const swap = (give: bigint, get: bigint, from: string, into: string) =>
  new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({
      contractAddress: new Address(SOROSWAP_ROUTER).toScAddress(), functionName: "swap_exact_tokens_for_tokens",
      args: [i128(give), i128(get), xdr.ScVal.scvVec([adr(from), adr(into)]), adr(ACCOUNT), nativeToScVal(1_800_000_000n, { type: "u64" })],
    })),
    subInvocations: [transferInvocation(ACCOUNT, SHOP, give, from)],
  });

describe("the extension and the Orak read the same", () => {
  it.each<[string, xdr.SorobanAuthorizedInvocation]>([
    ["a small payment", transferInvocation(ACCOUNT, TO, 1n)],
    ["a round one", transferInvocation(ACCOUNT, TO, 250_000_000n)],
    ["a long one, to a contract", transferInvocation(ACCOUNT, SHOP, 12_345_678_901_234_567n)],
    ["test USDC to an M address", transferInvocation(ACCOUNT, new MuxedAccount(new Account(TO, "0"), "7788").accountId(), 15_000_000n, TESTNET.usdcSac)],
    ["a swap", swap(100_000_000n, 12_500_000n, TESTNET.xlmSac, TESTNET.usdcSac)],
    ["a swap the other way", swap(1n, 0n, TESTNET.usdcSac, TESTNET.xlmSac)],
  ])("%s", async (_, inv) => {
    const { link } = await deviceOf("wasm"), pre = preimage(inv), mine = readEntry(Buffer.from(pre).toString("base64"), ACCOUNT);
    const { review } = await link.request(pre, { label: "shop.example" });
    expect(agrees(mine, review), JSON.stringify([mine, review])).toBe(true);
    if (mine.memo) expect(review.memo).toBe(mine.memo);
  });
});
