#!/usr/bin/env node
// Demo 14, on Stellar testnet in a real Chrome: the Orak lets a passkey in, the passkey pays a small amount alone, and is refused over the
// account's daily limit.
//   pnpm web:build && pnpm test:browser:pass     the built site as vercel.json has it; about two minutes
//   ORAK_WEB=https://… pnpm test:browser:pass    a copy that is hosted elsewhere
// The passkey comes from Chrome's virtual authenticator, not from a finger or a phone. SHOTS=dir saves each step. Every payment is checked
// on Horizon, and the limit is read from the account itself. A new account, faucet money only.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import path from "node:path";
import { rpc } from "@stellar/stellar-sdk";
import { accountInfo } from "orak-stellar-sdk/browser";
import { chrome, cutOff, finger, hostedCopy, onTop, picked, picture } from "./lib.mjs";

const copy = process.env.ORAK_WEB ? undefined : await hostedCopy(), BASE = copy?.url ?? process.env.ORAK_WEB, HORIZON = "https://horizon-testnet.stellar.org/transactions/";
const T0 = Date.now(), say = (m) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`), errors = [], bad = [];
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  say(`ok       ${what}`);
};
const b = await chrome(), ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), cdp = await ctx.newCDPSession(p);
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
p.on("pageerror", (e) => errors.push(e.message));
await cdp.send("WebAuthn.enable");
await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
const { hold } = finger(p), button = (name) => p.getByRole("button", { name, exact: true }).first(), head = (name, ms = 120_000) => p.getByRole("heading", { name }).first().waitFor({ timeout: ms });
const look = async (name) => {
  for (const [width, height] of [[1440, 900], [1180, 820], [430, 932], [390, 844], [375, 667]]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => scrollTo(0, 0));
    await p.waitForTimeout(1300);
    const cut = [...(await p.evaluate(cutOff)), ...(await p.evaluate(onTop))], wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (cut.length || wide > 0) bad.push(`${name} at ${width} x ${height}: ${cut.join(", ")}${wide > 0 ? ` scrolls sideways by ${wide}px` : ""}`);
    if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, `pass-${name}-${width}.png`) });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.waitForTimeout(900);
};
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}"));
const s = new rpc.Server("https://soroban-testnet.stellar.org"), account = async () => accountInfo(s, (await saved()).account);
/** The page's last entry, from Horizon and not from the page. */
const onHorizon = async (landed, by) => {
  const { log: [row] } = await saved();
  let on;
  for (let i = 0; i < 20 && !on; i++) {
    const r = await fetch(HORIZON + row.tx.hash);
    if (r.ok) on = await r.json();
    else await new Promise((f) => setTimeout(f, 1500));
  }
  must(on?.successful === landed && row.by === by && row.result === (landed ? "landed" : "refused"), `${row.what}, by ${row.by}: ${row.result} on chain, ${row.tx.hash}`);
  return row;
};
const amount = (x) => p.locator(".slip-amount input").fill(x);

let failed;
try {
  await p.goto(BASE + "/try");
  await button("Make my keys").click({ timeout: 60_000 });
  await picked(p, "24 new backup words", "words", 60_000);
  await hold();
  await head(/^Send$/);
  await button("Ask the Orak").waitFor({ timeout: 60_000 });
  must(!(await button("Add a passkey").count()), "before the first payment nothing asks for a passkey");
  await button("Ask the Orak").click();
  await picked(p);
  await hold();
  await head("Landed.");
  await onHorizon(true, "your Orak");
  await button("Send another").click();
  await button("Add a passkey").waitFor();
  await look("offer");

  await button("Add a passkey").click();
  await picked(p);
  await hold();
  await head("Passkey added.");
  await onHorizon(true, "your Orak");
  await look("added");
  const { passkey, dailyLimitXlm: limit } = await account();
  must(!!passkey && limit === 50, `the account knows the passkey, and lets it spend ${limit} XLM a day`);

  await button("Pay with it").click();
  await amount("5");
  await button("Use my passkey").waitFor();
  await look("slip");
  await p.evaluate(() => {
    const get = navigator.credentials.get.bind(navigator.credentials);
    navigator.credentials.get = async () => { navigator.credentials.get = get; throw new DOMException("closed", "NotAllowedError"); };
  });
  await button("Use my passkey").click();
  await p.getByRole("alert").filter({ hasText: "The passkey prompt was closed." }).waitFor({ timeout: 60_000 });
  must((await account()).spentToday.passkeyXlm === 0, "a closed prompt sends nothing");
  await button("Use my passkey").click();
  await head("Landed.");
  await onHorizon(true, "your passkey");
  must((await account()).spentToday.passkeyXlm === 5, "the account counted 5 XLM");
  await look("paid");

  await button("Send another").click();
  await p.getByText("45 today by passkey").waitFor();
  await amount("46");
  await button("Use my passkey").click();
  await head("Refused on chain.");
  must(/OverDailyLimit/.test((await onHorizon(false, "your passkey")).why), "46 is over what is left, and the account says why");
  await p.getByText("Over your passkey’s limit for today").waitFor({ timeout: 5_000 });
  must((await account()).spentToday.passkeyXlm === 5, "nothing more was spent");
  await look("over");
  await button("Send another").click();
  await button("Ask the Orak").click();
  await picked(p);
  await hold();
  await head("Landed.");
  await onHorizon(true, "your Orak");
  if (bad.length) throw new Error(`looks wrong: ${bad.join("; ")}`);
  if (errors.length) throw new Error(`console errors: ${errors.join(" | ")}`);
} catch (e) {
  failed = e;
  if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, "pass-failed.png") }).catch(() => {});
}
await b.close();
copy?.close();
if (failed) {
  console.error(`FAILED: ${failed.message}${errors.length ? `\n${errors.join("\n")}` : ""}${bad.length ? `\n${bad.join("\n")}` : ""}`);
  process.exit(1);
}
say("PASS     the passkey paid 5 XLM alone and was refused 46. The Orak still pays any amount. The passkey was Chrome's virtual one.");
