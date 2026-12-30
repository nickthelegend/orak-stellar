// A test shop with one thing in it. It knows Stellar Wallets Kit and our module, nothing else about Orak. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { txUrl } from "orak-stellar-sdk/browser";
import { Icons } from "../components/kit";
import { Page } from "../components/Shell";
import { shortAddr } from "../data";
import { begin, connect, leave, openTill, payByApproval, payByTransaction } from "../shop/till";
import "./shop.css";

const PRICE = 20_000_000n;
export default function Shop() {
  const [who, setWho] = useState<string>(), [doing, setDoing] = useState<"connect" | "pay" | "asks" | null>(null), [paid, setPaid] = useState<string>(), [err, setErr] = useState<string>();
  useEffect(() => begin(() => setWho(undefined)), []);
  const go = async (what: "connect" | "pay", f: () => Promise<void>) => {
    setDoing(what), setErr(undefined);
    await f().catch((e: { message?: string; code?: number }) => e.message !== "The user closed the modal." && setErr(e.message ?? "That didn’t work."));
    setDoing(null);
  };
  const pay = (way: typeof payByApproval) => go("pay", async () => (setPaid(undefined), setPaid(await way(who!, PRICE, () => setDoing("asks")))));
  return (
    <Page cta={false}>
      <section className="wrap shop">
        <img src="/art/bridge.webp" alt="A braided copper USB cable in an aluminium box" width={620} height={620} />
        <div>
          <span className="chip qemu"><span className="dot" /> Test shop</span>
          <h1>Copper cable</h1>
          <p className="shop-price">2 <small>XLM</small></p>
          {!who ? (
            <button type="button" className="btn primary big" disabled={!!doing} onClick={() => void go("connect", async () => (setWho(await connect()), void openTill().catch(() => {})))}>Connect a wallet</button>
          ) : (
            <div className="shop-do">
              <button type="button" className="btn primary big" disabled={!!doing} onClick={() => void pay(payByApproval)}>{doing === "asks" ? "Answer on your Orak" : doing === "pay" ? "One moment" : "Pay 2 XLM"}</button>
              <button type="button" className="btn big" disabled={!!doing} onClick={() => void pay(payByTransaction)}>As a transaction</button>
            </div>
          )}
          {who && <p className="shop-who"><span className="mono">{shortAddr(who)}</span> <button type="button" onClick={() => void leave()}>Disconnect</button></p>}
          {paid && <p className="shop-paid" role="status">Paid. <a href={txUrl(paid)} target="_blank" rel="noreferrer">See it {Icons.ext}</a></p>}
          {err && <p className="note-err" role="alert">{err}</p>}
        </div>
      </section>
    </Page>
  );
}
