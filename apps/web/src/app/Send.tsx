// Send from your account. The slip is the laptop; asking makes the phone on the table ring, it opens, you read what it read, and
// hold. With a real Orak the phone that rings is the one in your hand. `team`: from the treasury, where any two of three hold, one
// after the other. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { PqScheme } from "orak-stellar-sdk/browser";
import { remember, usePayLink } from "../components/pay-link";
import { Slip } from "../components/Slip";
import { fmtLeft, shortAddr } from "../data";
import { drawn } from "../orak/device";
import { Cost, OnChain } from "../orak/Stage";
import { passkeysWork } from "../orak/passkey";
import { ALICE, addPasskey, askPhone, boot, clearRun, oraks, passPay, pay, price, useOrak, why } from "../orak/store";
import { Ask, asShown, type AskProps, type OnCall } from "./Ask";

export default function Send({ team, onCall, edge, next }: { team?: boolean; onCall: OnCall; edge?: AskProps["edge"]; /** what to do after it landed, before sending another */ next?: ReactNode }) {
  const o = useOrak(), go = useNavigate(), scan = () => (void askPhone(), go("/try")); // its code is shown there
  const lost = o.usb.phone && o.usb.state === "gone", dark = o.usb.phone && !!o.usb.away;
  const held = oraks(), have = [0, 1, 2].filter((i) => held[i]?.keys);
  const [picked, setPicked] = useState<number[]>([]);
  const two = [...(picked.length === 2 ? picked : have.slice(0, 2))].sort();
  const info = team ? o.treasuryInfo : o.info;
  const [to, setTo] = useState(ALICE);
  const [amount, setAmount] = useState("10");
  const [err, setErr] = useState<string | null>(null);
  const link = usePayLink(), asked = link.asked;
  const [swap, setSwap] = useState<number>();
  const [pq, setPq] = useState<PqScheme>("ml-dsa-65"), falcon = !team && !!o.info?.falcon && !!o.device?.keys?.falcon; // only an account that takes both has a choice
  const locked = team ? held.find((d, i) => two.includes(i) && d?.locked) : o.device?.locked ? o.device : undefined;
  const r = o.run, front = locked ?? (team ? held[r?.on ?? two[0] ?? 0] : o.device);
  useEffect(() => void boot(), []);
  useEffect(() => {
    if (link.error) setTo(""), setAmount(""); // never the slip's own 10 XLM to Alice in place of what a bad link asked for
    if (!asked) return;
    setTo(asked.to);
    setAmount(asked.req.amount ?? "");
  }, [asked, link.error]);
  // a shop that wants USDC: what it takes in XLM, before anybody presses anything
  useEffect(() => {
    let on = true;
    setSwap(undefined);
    setErr(null);
    if (asked?.asset === "USDC" && o.account && Number(amount) > 0) price(asked.to, amount, "USDC", team ? o.treasury : undefined).then((x) => on && setSwap(x), (x) => on && setErr((x as Error).message));
    return () => void (on = false);
  }, [asked, amount, o.account, o.treasury, team]);

  const forget = () => (link.clear(), setTo(""), setAmount(""));
  const submit = () => {
    setErr(null);
    pay(to, amount, asked?.shop?.domain ?? (to === ALICE ? "Alice" : undefined), asked?.asset, team ? two : undefined, falcon && pq === "falcon-512" ? pq : undefined)
      .then((tx) => void (tx && asked && remember(asked)))
      .catch((x) => setErr((x as Error).message));
  };
  const again = () => (void clearRun(), asked && forget());
  // small change without the Orak: a passkey, once the Orak has let it in, up to the account's own daily limit. Offered after a first payment
  const mine = !team && !asked && !locked && !dark && !lost ? o.info : null, small = !!mine?.passkey && !!o.passkey, left = mine ? Math.max(0, mine.dailyLimitXlm - mine.spentToday.passkeyXlm) : 0;
  const first = !!next && !!mine && !mine.passkey && passkeysWork() && o.log.some((l) => l.kind === "pay" && l.result === "landed");
  const quick = (what: () => Promise<unknown>) => () => (setErr(null), void what().catch((x) => setErr((x as Error).message)));
  const second = small ? { label: "Use my passkey", checks: true, run: quick(() => passPay(to, amount, to === ALICE ? "Alice" : undefined)) } : first ? { label: "Add a passkey", run: quick(addPasskey) } : undefined;
  const pass = r?.kind === "pass", adds = r?.kind === "passkey";
  const payee = r?.to && asShown(r.to).to, who = asked?.shop?.domain ?? (payee === ALICE ? "Alice" : payee ? shortAddr(payee) : ""), unit = r?.asset ?? "XLM";
  return (
    <Ask
      onCall={onCall}
      front={front}
      edge={edge}
      locked={!!locked}
      same={adds ? "Did you ask for this?" : team ? `Same on Orak ${held.indexOf(front ?? null) + 1}?` : undefined}
      crew={team && <span className="slip-two" role="img" aria-label={`Signed by ${r?.signedBy?.length ? r.signedBy.map((i) => `Orak ${i + 1}`).join(" and ") : "nobody yet"}`}>{two.map((i) => <i key={i} className={r?.signedBy?.includes(i) ? "signed" : r?.on === i ? "wait" : ""}>{i + 1}</i>)}</span>}
      chip={team && r && drawn(front) ? `Orak ${held.indexOf(front ?? null) + 1}, software demo` : undefined}
      by={pass ? "With your passkey" : undefined}
      sum={adds ? [<span className="word">{r.title}</span>, null] : [<>{r?.amount} <small>{unit}</small></>, r?.kind === "swap" ? r.title : `to ${who}`, r?.to]}
      end={{ landed: adds ? "Passkey added." : "Landed.", stopped: team ? "Nothing sent." : undefined, line: adds ? `${mine?.dailyLimitXlm ?? 50} XLM a day, without the Orak` : pass && r.phase === "refused" ? (/OverDailyLimit/.test(why(r.error)) ? "Over your passkey’s limit for today" : /Locked/.test(why(r.error)) ? "A friend locked your account" : undefined) : `${r?.amount} ${unit} to ${who}`, plain: pass, go: <>{r?.phase === "landed" && !adds && !pass && next}<button type="button" className={"btn big " + (r?.phase === "landed" && next && !adds && !pass ? "on-deck" : "primary")} onClick={again}>{adds ? "Pay with it" : "Send another"}</button></> }}
      slip={(pick) => (
        <>
          {next && <h1 className="sr">Send</h1>}
          <Slip
            to={to}
            amount={amount}
            onTo={(t) => (link.error && link.clear(), setTo(t))}
            onAmount={setAmount}
            signs={team && (
              <div className="slip-to" role="group" aria-label="Which two sign">
                <span>Who signs</span>
                <span className="slip-two">{held.map((d, i) => <button key={i} type="button" aria-pressed={two.includes(i)} aria-label={`Orak ${i + 1}`} disabled={!d?.keys || two.includes(i)} onClick={() => setPicked([two[1], i])}>{i + 1}</button>)}</span>
              </div>
            )}
            pq={falcon && (
              <div className="slip-to slip-pq" role="radiogroup" aria-label="Quantum-safe signature">
                {(["ml-dsa-65", "falcon-512"] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={pq === k} onClick={() => setPq(k)}>{k === "ml-dsa-65" ? "ML-DSA-65" : "Falcon-512"}</button>)}
              </div>
            )}
            friend={ALICE ? { name: "Alice", address: ALICE } : undefined}
            asked={asked && { ...asked, swap }}
            onLink={link.open}
            onForget={forget}
            onSubmit={lost ? scan : locked ? pick : submit}
            ready={lost || (dark ? false : !!locked) || (!dark && (team ? two.length === 2 : !!o.device?.keys) && !link.reading && !(asked && err))}
            label={lost ? "Scan with your phone" : dark ? "Wake your phone" : locked ? "Type your PIN" : o.usb.state === "gone" ? "Plug in your Orak" : !front?.keys ? (o.usb.phone ? "Looking for your phone" : "Starting the Orak") : link.reading ? "Reading the link" : swap ? "Swap, then pay" : team ? `Ask Oraks ${two.map((i) => i + 1).join(" and ")}` : "Ask the Orak"}
            second={second}
            error={link.error ?? err ?? o.bootError ?? (r?.phase === "error" ? <>{r.error}{r.tx && <> <OnChain tx={r.tx} /></>}</> : null)}
          />
          {dark ? <button type="button" className="quiet" onClick={scan}>Scan again</button> : o.toppingUp ? <Cost topping /> : <p className="fee">{info ? `${fmtLeft(info.balanceXlm)} XLM to spend${small ? `, ${fmtLeft(left)} today by passkey` : ""}` : "\u00a0"}{next && info && !o.log.some((l) => l.kind === "move") && <Link to="/app/move" className="quiet bring">Bring your old account</Link>}</p>}
        </>
      )}
    />
  );
}
