// The last asks and the sites that may ask, as rows: in the popup a few, in the tab all. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { txUrl } from "orak-stellar-sdk/browser";
import { chain, holds, type Holds } from "../account";
import { SITE } from "../config";
import { change, get, put, type Asked, type Orak, type Site } from "../db";
import { lookFor } from "../landed";
import { Copy, Icons, fit, grouped, host, money, useKept } from "./parts";

export const useOrak = () => useKept(async () => (await get("orak")) ?? null);
const SLOW = 10_000;
/** What it holds now, read again while the page is open. `old`: what it held the last time, until testnet has answered. Null: it doesn't answer. */
export function useHolds(account?: string): (Holds & { old?: true }) | null | undefined {
  const [h, set] = useState<(Holds & { old?: true }) | null>();
  useEffect(() => {
    if (!account) return set(undefined);
    let on = true, t: ReturnType<typeof setTimeout>;
    void get("held").then((x) => on && x?.account === account && set((was) => (was && !was.old ? was : { xlm: x.xlm, usdc: x.usdc, old: true })));
    const look = async () => {
      const late = setTimeout(() => on && set((was) => was ?? null), SLOW), x = await holds(account).catch(() => null);
      clearTimeout(late);
      if (!on) return;
      set((was) => x ?? (was ? { ...was, old: true } : null));
      const was = x && (await get("held"));
      if (x && (was?.account !== account || was.xlm !== x.xlm || was.usdc !== x.usdc)) await put("held", { account, ...x });
      if (on) t = setTimeout(look, 15_000);
    };
    void look();
    return () => ((on = false), clearTimeout(t));
  }, [account]);
  return h;
}
/** Looks for what the sites sent, until nothing is open. */
export function useLanded() {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>, on = true;
    const go = () => void lookFor(chain).catch(() => true).then((more) => on && (t = setTimeout(go, more ? 4_000 : 15_000)));
    go();
    return () => ((on = false), clearTimeout(t));
  }, []);
}

export function Have({ orak, h }: { orak: Orak; h: ReturnType<typeof useHolds> }) {
  const x = h ? money(h.xlm) : "";
  return (
    <>
      {h === null ? <h1 className="off" style={{ whiteSpace: "normal", fontSize: 30, letterSpacing: "-0.02em" }}>Testnet doesn’t answer.</h1> : <h1 className={h?.old ? "old" : ""} title={h?.old ? "What it held before" : undefined} style={fit(x, 7)}>{x || "\u2007"}{x && <small>XLM</small>}</h1>}
      {!!h?.usdc && <p className="who">{money(h.usdc)} USDC</p>}
      <Copy of={orak.account!} />
    </>
  );
}

const ago = (t: number) => {
  const m = Math.floor((Date.now() - t) / 60_000);
  return m < 1 ? "now" : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
const END: Record<Asked["end"], string> = { signed: "Signed", landed: "Paid", lapsed: "Never sent", no: "Rejected", wont: "Refused" };
type Some = { most?: number; onMore?: () => void };
const More = ({ n, most, onMore }: Some & { n: number }) => (most && n > most ? <button type="button" className="go" onClick={onMore}>All {n}</button> : null);
export function Asks({ most, onMore }: Some) {
  const all = useKept(async () => (await get("asks")) ?? []);
  if (!all) return null;
  if (!all.length) return <p className="none">Nothing yet.</p>;
  return (
    <>
      <ul className="rows">
        {all.slice(0, most).map((a) => {
          const ok = a.end === "landed" || a.end === "signed";
          return (
            <li key={a.id}>
              <i className={`ico ${a.end === "landed" ? "up" : ok ? "" : "no"}`}>{!ok ? Icons.cross : a.kind === "swap" ? Icons.swap : Icons.send}</i>
              <div><b>{a.amount ? `${grouped(a.amount)} ${a.asset}` : "Unreadable"}</b><span title={a.why ?? a.site}>{host(a.site)}</span></div>
              {a.hash ? <a href={txUrl(a.hash)} target="_blank" rel="noreferrer" aria-label={`See ${a.amount} ${a.asset} on the explorer`}>{a.kind === "swap" ? "Swapped" : "Paid"} {Icons.ext}</a> : <em>{a.why === "Not answered" ? "No answer" : END[a.end]}</em>}
            </li>
          );
        })}
      </ul>
      <More n={all.length} most={most} onMore={onMore} />
    </>
  );
}

export function Sites({ most, onMore }: Some) {
  const all = useKept(async () => (await get("sites")) ?? []);
  if (!all) return null;
  if (!all.length) return <><p className="none">No site is connected.</p><a className="go" href={`${SITE}/shop`} target="_blank" rel="noreferrer">Try our test shop {Icons.ext}</a></>;
  return (
    <>
      <ul className="rows">
        {all.slice(0, most).map((s: Site) => (
          <li key={s.origin}>
            <i className="ico">{host(s.origin).replace(/^www\./, "")[0]}</i>
            <div><b title={s.origin}>{host(s.origin)}</b></div>
            <button type="button" aria-label={`Remove ${host(s.origin)}`} onClick={() => void change("sites", (was) => was.filter((x) => x.origin !== s.origin))}>Remove</button>
          </li>
        ))}
      </ul>
      <More n={all.length} most={most} onMore={onMore} />
    </>
  );
}
