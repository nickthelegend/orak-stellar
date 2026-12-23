// Claude Haiku with an allowance, live on testnet: it picks the tool calls, pays Stellar's own x402 demo service (https://stellar.org/x402-demo)
// with its own key, and the account's contract refuses what is over the limit. Run by hand, because every run costs money at Anthropic:
//   pnpm test:agent:testnet              Claude. Needs ANTHROPIC_API_KEY in the environment; without it: "Setup required", and nothing runs.
//   pnpm test:agent:testnet --script     the same tools in a fixed order, no AI, no key
// One task and at most 8 calls to Claude per run. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { txUrl } from "orak-stellar-sdk";
import { MODEL, MOST_TURNS, STELLAR_DEMO, script, use, work, type Step } from "../src/agent.js";
import { KEY, claude, hasKey } from "../src/claude.js";
import { check, fee, s, usdc, withAllowance } from "./orak.js";

const scripted = process.argv.includes("--script");
if (!scripted && !hasKey()) {
  console.log(`Setup required: ${KEY}. Without it, the same tools run as a script: pnpm test:agent:testnet --script`);
  process.exit(2);
}
console.log(scripted ? "A SCRIPT, no AI: the tools in a fixed order.\n" : `${MODEL}, at most ${MOST_TURNS} calls.\n`);
const { offer, payer, account, key } = await withAllowance(), had = await usdc(account);
const on = (x: Step) => {
  console.log(`  ${x.tool}${x.input.url ? ` ${x.input.url}` : ""}\n      ${x.says.split("\n")[0].slice(0, 160)}`);
  if (x.first) console.log(`      ${x.first}  0.0000001 USDC first, to write the account's record of the day`);
  if (x.tx) console.log(`      ${txUrl(x.tx)}${x.refused ? "  FAILED, as it should" : ""}`);
};
const hand = (tool: string, input: { url?: string }) => use(tool, input, { s, account, key, payer, fee });
let steps: Step[];
if (scripted) steps = await script(STELLAR_DEMO, hand, on);
else {
  const task = "Read Stellar's paid page three times, one after the other, and tell me what happened each time.";
  console.log(`\nYou: ${task}\n`);
  const d = await work(task, claude(MOST_TURNS), hand, on);
  steps = d.steps;
  console.log(`\nClaude: ${d.says}\n\n${d.turns} calls, ${d.tokens.in} tokens in, ${d.tokens.out} out: $${d.usd.toFixed(5)}`);
}
const paid = steps.filter((x) => x.tool === "pay_for_page" && x.ok), refused = steps.filter((x) => x.refused), left = had - (await usdc(account));
check(paid.length === 2 && paid.every((x) => x.tx), `${paid.length} pages paid for`);
check(refused.length >= 1 && refused.every((x) => /over the allowance/.test(x.says) && x.tx), `${refused.length} refused by the account's contract, over the allowance`);
const first = steps.some((x) => x.first); // only while storage is dear: then the service won't pay for the account's first record
check(left === offer.units * 2n + (first ? 1n : 0n), `${Number(left) / 1e7} USDC left the account: the two pages${first ? ", and the first 0.0000001" : ""}`);
console.log(`\nPASS on testnet. ${scripted ? "A script chose the calls, not an AI." : "Claude chose the calls."} The Orak was the firmware as WebAssembly, which says nothing about the phone.`);
process.exit(0);
