// A server that is too busy to simulate is asked again; any other answer is taken as it is. Played by a small server on this computer:
// testnet can't be made to be busy when we want it. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import http from "node:http";
import { Account, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import { friendbot } from "../src/chain.js";
import { TESTNET } from "../src/network.js";
import { PatientServer, isBusy } from "../src/patient.js";

const FULL = { code: -32000, message: "preflight queue full; retry later" }, tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), "0"), { fee: "100", networkPassphrase: Networks.TESTNET }).addOperation(Operation.bumpSequence({ bumpTo: "1" })).setTimeout(60).build();
/** Answers with each of these in turn, the last one for ever; says how often it was asked. */
const played = async (answers: object[], use: (s: PatientServer) => Promise<void>) => {
  let asked = 0;
  const srv = http.createServer((req, res) => {
    let b = "";
    req.on("data", (d) => (b += d)).on("end", () => res.setHeader("content-type", "application/json").end(JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(b).id, ...answers[Math.min(asked++, answers.length - 1)] })));
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const s = new PatientServer(`http://127.0.0.1:${(srv.address() as { port: number }).port}`, { allowHttp: true });
  s.waits = [1, 1, 1, 1];
  try {
    await use(s);
  } finally {
    srv.close();
  }
  return asked;
};

it("asks again while the server is full, however it says so, and takes the answer", async () => {
  const no = { result: { latestLedger: 7, error: "HostError: Error(Contract, #7)", events: [] } };
  expect(await played([{ error: FULL }, { result: { latestLedger: 7, error: FULL.message, events: [] } }, no], async (s) => expect(await s.simulateTransaction(tx)).toMatchObject({ error: no.result.error }))).toBe(3);
});
it("gives up after five, with the server's own words", async () => {
  expect(await played([{ error: FULL }], async (s) => void (await expect(s.simulateTransaction(tx)).rejects.toMatchObject({ message: FULL.message })))).toBe(5);
});
it("doesn't repeat what failed for another reason", async () => {
  expect(await played([{ error: { code: -32602, message: "could not unmarshal transaction" } }], async (s) => void (await expect(s.simulateTransaction(tx)).rejects.toMatchObject({ code: -32602 })))).toBe(1);
  expect(["Error(Contract, #7)", "Error(Contract, #503)", "Failed to fetch", "HostError: Error(Budget, ExceededLimit)"].filter(isBusy)).toEqual([]);
  expect([FULL, new Error("Request failed with status code 503")].every(isBusy)).toBe(true);
});
it("takes a refusal as the answer, whatever numbers are in it", async () => {
  const no = { result: { latestLedger: 7, error: "HostError: Error(Contract, #503)\nEvent log: [Diagnostic Event] data: [504, 429]", events: [] } };
  expect(await played([no], async (s) => expect(await s.simulateTransaction(tx)).toMatchObject({ error: no.result.error }))).toBe(1);
});

/** A faucet that answers with each of these in turn, 0 for a line that breaks. */
const faucet = async (codes: number[], use: () => Promise<void>) => {
  let asked = 0;
  const srv = http.createServer((_, res) => {
    const code = codes[Math.min(asked++, codes.length - 1)];
    code ? res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify({ hash: "ab" })) : res.destroy();
  }), was = TESTNET.friendbot, at = TESTNET as { friendbot: string };
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  at.friendbot = `http://127.0.0.1:${(srv.address() as { port: number }).port}/`;
  try {
    await use();
  } finally {
    at.friendbot = was;
    srv.close();
  }
  return asked;
};
it("asks a faucet that breaks off again, and no more than three times", async () => {
  expect(await faucet([504, 0, 200], async () => expect(await friendbot("G", [1, 1])).toBe("ab"))).toBe(3);
  expect(await faucet([504], async () => void (await expect(friendbot("G", [1, 1])).rejects.toThrow("HTTP 504")))).toBe(3);
  expect(await faucet([400], async () => expect(await friendbot("G", [1, 1])).toBeUndefined())).toBe(1);
  expect(await faucet([404], async () => void (await expect(friendbot("G", [1, 1])).rejects.toThrow("HTTP 404")))).toBe(1);
});
