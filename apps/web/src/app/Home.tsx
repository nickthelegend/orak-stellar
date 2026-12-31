// The account's home. On the table: what it holds, and the phone, asleep. On the sheet over it: what each key may still spend
// today, what waits for you, and what moved. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { spoken } from "orak-stellar-sdk/browser";
import { useState } from "react";
import { Link } from "react-router-dom";
import { usePoll, type Pending } from "../api";
import { Icons } from "../components/kit";
import { CountUp, EASE_OUT, m } from "../components/motion";
import { ALICE_ADDRESS, RUNS, ended, fmtLeft, fmtXlm, isOrak, shortAddr, stepName } from "../data";
import { readActivity, useLive, type AccountInfo, type Live } from "../live";
import { OnChain } from "./parts";

export interface Vault { key: "mine" | "treasury" | "bridge" | "demo"; label: string; id: string }
export const nameFor = (a: string) => (a === ALICE_ADDRESS ? "Alice" : shortAddr(a));

/** A quiet second way to receive: everything an old account can give. On a wide table beside Receive, else under the keys. */
const Bring = () => <Link to="/app/move" className="quiet bring">Bring your old account</Link>;

/** On the table: which account, what it holds, and the two things to do with it. */
export function Purse({ vaults, vault, onPick, acc, again, signs, treasury }: { vaults: Vault[]; vault: Vault; onPick: (v: Vault) => void; acc: Live<AccountInfo>; again: () => void; /** an Orak here can sign for it */ signs: boolean; /** offers to open one */ treasury: boolean }) {
  const [copied, setCopied] = useState(false);
  const a = acc.state === "ok" ? acc.data : null;
  const copy = () => {
    void navigator.clipboard?.writeText(vault.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="purse">
      <div className="accts" role="radiogroup" aria-label="Which account">
        {vaults.map((v) => <button key={v.key} type="button" role="radio" aria-checked={v === vault} onClick={() => onPick(v)} title={v.id}>{v.label}</button>)}
        {treasury && <Link to="/app/treasury">Treasury {Icons.plus}</Link>}
      </div>
      {acc.state === "error" ? (
        <div className="purse-err"><b>Testnet didn’t answer.</b><p>{acc.error}</p><button className="btn on-deck" onClick={again}>Try again</button></div>
      ) : (
        <strong className="holds-xlm" aria-busy={!a} style={{ "--n": a ? Math.floor(a.balanceXlm).toLocaleString("en-US").length : 6 } as React.CSSProperties}>{a ? <CountUp value={a.balanceXlm} format={(n) => Math.floor(n).toLocaleString("en-US")} /> : <i className="skeleton" />} <small>XLM</small></strong>
      )}
      <div className="purse-do">
        {signs ? <Link to="/app/send" className="btn primary big">Send</Link> : <Link to="/try" className="btn primary big">Open your own</Link>}
        <button type="button" className="btn on-deck big" onClick={copy} title={vault.id}>{copied ? "Address copied" : "Receive"}</button>
        <a className="on-chain" href={`https://stellar.expert/explorer/testnet/contract/${vault.id}`} target="_blank" rel="noreferrer" title={vault.id}>On chain {Icons.ext}</a>
        {vault.key === "mine" && <Bring />}
      </div>
    </div>
  );
}

/** One key, and how much of today it has used: an empty track is a day nothing was spent of. */
function Key({ name, says, unit, part, spent, to, tone }: { name: string; says: string; unit?: string; /** 0..1 used */ part?: number; spent?: string; to?: string; tone?: "all" }) {
  return (
    <li className={part === undefined ? tone ?? "none" : undefined} title={spent}>
      <span>{to ? <Link to={to}>{name} {Icons.arrow}</Link> : name}</span>
      <strong>{says} {unit && <small>{unit}</small>}</strong>
      {part !== undefined && <i aria-hidden="true"><m.b initial={{ scaleX: 0 }} animate={{ scaleX: part }} transition={{ duration: 0.9, ease: EASE_OUT }} /></i>}
    </li>
  );
}

function Keys({ a, signs }: { a: AccountInfo; signs: boolean }) {
  const left = (cap: number, spent: number) => Math.max(0, cap - spent), allow = signs ? "/app/allowance" : undefined;
  const pass = left(a.dailyLimitXlm, a.spentToday.passkeyXlm), agent = a.agent && left(a.agent.perDay, a.spentToday.agent);
  const used = (cap: number, l: number, asset: string) => `${fmtXlm(cap - l)} of ${fmtXlm(cap)} ${asset} spent today`;
  const wait = a.rotation ? Math.max(0, a.rotation.eta - Date.now() / 1000) : 0;
  return (
    <ul className="keys" aria-label="What each key may spend">
      <Key name="Orak" says={a.oraks.length > 1 ? `${a.threshold} of ${a.oraks.length} sign` : "Any amount"} tone="all" />
      {a.agent ? <Key name="AI agent" says={fmtLeft(agent!)} unit={`${a.agent.asset} ${agent! < a.agent.perDay ? "left today" : "a day, unused"}`} part={1 - agent! / a.agent.perDay} spent={used(a.agent.perDay, agent!, a.agent.asset)} to={allow} /> : <Key name="AI agent" says="No allowance" to={allow} />}
      {a.passkey ? <Key name="Passkey" says={fmtLeft(pass)} unit={pass < a.dailyLimitXlm ? "XLM left today" : "XLM a day, unused"} part={1 - pass / a.dailyLimitXlm} spent={used(a.dailyLimitXlm, pass, "XLM")} /> : <Key name="Passkey" says="Not set" />}
      {a.rotation ? <Key name="New Orak" says={wait ? `In ${spoken(wait).join(" ")}` : "Ready"} part={1 - Math.min(1, wait / a.timelockSecs)} to={signs ? (a.rotation.byFriends ? "/app/friends" : "/try/rotate") : undefined} />
      : a.friends?.who.length ? <Key name="Friends" says={a.locked ? "Locked" : `${a.friends.need} of ${a.friends.who.length}`} unit={a.locked ? undefined : "bring it back"} to={signs ? "/app/friends" : undefined} />
      : a.friends && signs && a.oraks.length === 1 ? <Key name="Lost your Orak?" says="Pick friends" to="/app/friends" />
      : <Key name="Lost your Orak?" says={spoken(a.timelockSecs).join(" ")} unit="to a new one" to={signs ? "/try/rotate" : undefined} />}
    </ul>
  );
}

/** What waits for you. Nothing waits, nothing shows. */
function Waiting({ a, signs }: { a: AccountInfo | null; signs: boolean }) {
  const p = usePoll<Pending | null>("/api/pending", 3000), d = p.state === "ok" ? p.data : null;
  const asks = d && (d.stage === "asking" || d.stage === "review");
  if (!asks && !((a?.rotation || a?.locked || a?.friends?.votes.length) && signs)) return null;
  return (
    <section className="waits">
      <h2>Waiting for you</h2>
      {asks && <Link to="/app/approvals"><b>{d.review?.amount ? `${d.review.amount} ${d.review.asset} to ${nameFor(d.review.to)}` : "A request"}</b><span>On the Orak’s screen {Icons.arrow}</span></Link>}
      {a?.rotation && signs && <Link to={a.rotation.byFriends ? "/app/friends" : "/try/rotate"}><b>A new Orak wants in</b><span>Cancel or finish {Icons.arrow}</span></Link>}
      {!a?.rotation && !!a?.friends?.votes.length && signs && <Link to="/app/friends"><b>A friend wants a new Orak in</b><span>Have a look {Icons.arrow}</span></Link>}
      {a?.locked && signs && <Link to="/app/friends"><b>A friend locked it</b><span>Unlock it {Icons.arrow}</span></Link>}
    </section>
  );
}

function Moved({ vault }: { vault: Vault }) {
  const [act, again] = useLive(readActivity, vault.id, 45000);
  if (act.state === "loading") return <section className="moved" aria-busy="true"><h2>Today</h2>{[80, 64, 72].map((w) => <div key={w} className="skeleton" style={{ width: `${w}%`, margin: "26px 0" }} />)}</section>;
  if (act.state === "ok" && act.data.length > 0)
    return (
      <section className="moved">
        <h2>Today</h2>
        <ul>
          {act.data.slice(0, 6).map((e) => {
            const who = e.direction === "out" ? e.to : e.from;
            return (
              <li key={e.tx + e.amountXlm + e.direction}>
                <strong className={e.direction}>{e.direction === "out" ? "−" : "+"}{fmtXlm(e.amountXlm)} <small>XLM</small></strong>
                <b title={who}>{nameFor(who)}</b>
                <time dateTime={e.at}>{new Date(e.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</time>
                <OnChain href={e.explorer} hash={e.tx} small />
              </li>
            );
          })}
        </ul>
      </section>
    );
  const failed = act.state === "error" && <p className="note-err">{act.error} <button className="quiet" onClick={again}>Try again</button></p>;
  if (vault.key === "mine") return failed ? <section className="moved"><h2>Today</h2>{failed}</section> : null;
  const recorded = RUNS.flatMap((r) => r.steps.map((s, i) => ({ s, r, i }))).filter((x) => x.s.tx && isOrak(x.s) && x.r.id !== "0-setup").slice(-5).reverse();
  return (
    <section className="moved">
      <h2>Quiet today <span className="soft-chip">Recorded earlier</span></h2>
      {failed}
      <ul>
        {recorded.map(({ s, r, i }) => (
          <li key={s.tx!.hash}>
            <strong className={ended(s) === "landed" ? "word" : "word bad"}>{ended(s) === "landed" ? "Landed" : "Refused"}</strong>
            <b title={s.what}>{stepName(r, i)}</b>
            <time dateTime={r.ranAt}>{new Date(r.ranAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time>
            <OnChain href={s.tx!.explorer} hash={s.tx!.hash} small />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Sheet({ vault, acc, signs }: { vault: Vault; acc: Live<AccountInfo>; signs: boolean }) {
  const a = acc.state === "ok" ? acc.data : null;
  return (
    <div className="sheet">
      <div className="wrap">
        {a ? <Keys a={a} signs={signs} /> : acc.state === "loading" && <ul className="keys" aria-busy="true">{[0, 1, 2, 3].map((i) => <li key={i}><div className="skeleton" /></li>)}</ul>}
        {vault.key === "mine" && <Bring />}
        <Waiting a={a} signs={signs} />
        <Moved key={vault.id} vault={vault} />
      </div>
    </div>
  );
}
