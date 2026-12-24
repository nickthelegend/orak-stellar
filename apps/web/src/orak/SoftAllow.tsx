// An allowance for an agent, from the account this browser opened: the Orak holds for it once, then the agent pays alone and the
// account contract keeps it to its caps. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Ask, type OnCall } from "../app/Ask";
import { AllowForm, AllowSet, SlipWait, type AllowDraft, type Known } from "../components/AllowSlip";
import { fmtLeft, shortAddr } from "../data";
import { Cost, OnChain } from "./Stage";
import { ALICE, agentAddress, agentIs, agentPay, boot, clearRun, removeAllowance, setAllowance, useOrak, why } from "./store";

const plain = (n: bigint) => String(Number(n) / 1e7);

export default function SoftAllow({ onCall }: { onCall: OnCall }) {
  const o = useOrak();
  const [draft, setDraft] = useState<AllowDraft>({ to: ALICE, each: "5", day: "12", asset: "XLM", key: "" });
  const [me, setMe] = useState<string>();
  const [err, setErr] = useState<string | null>(null);
  const [shop, setShop] = useState<Known>();
  useEffect(() => {
    void boot().then(() => {
      const key = agentAddress();
      setMe(key);
      setDraft((d) => ({ ...d, key: d.key || key }));
    }, () => {});
    // a real service that sells a page, and what it asks for one; it isn't offered where it can't be reached
    void import("./agent-run").then((m) => m.paidPage()).then((x) => x && (x.asset === "USDC" || x.asset === "XLM") && setShop({ name: "stellar.org", address: x.to, fills: { each: plain(x.units), day: plain((x.units * 5n) / 2n), asset: x.asset } }), () => {});
  }, []);
  const r = o.run, a = o.info?.agent, mine = !!a && !!me && agentIs(a.key), alone = r?.kind === "agent", locked = !!o.device?.locked;
  const go = (f: () => Promise<unknown>) => (setErr(null), void f().catch((x) => setErr((x as Error).message)));
  const friends: Known[] = [...(ALICE ? [{ name: "Alice", address: ALICE }] : []), ...(shop ? [shop] : [])];
  const named = (to: string) => friends.find((k) => k.address === to)?.name, who = r?.to ? named(r.to) ?? shortAddr(r.to) : "";
  const works = shop && a?.recipients[0] === shop.address ? "/app/agent" : undefined;
  const error = err ?? o.bootError ?? o.infoError ?? (r?.phase === "error" ? <>{r.error}{r.tx && <> <OnChain tx={r.tx} /></>}</> : null);
  const ready = locked || (!!o.device?.keys && !!o.info), over = !!r?.error && /OverAgentCap/.test(why(r.error));
  const again = (says: string, second?: boolean) => <button type="button" className={"btn big " + (second ? "on-deck" : "primary")} onClick={() => void clearRun()}>{says}</button>;
  return (
    <Ask
      onCall={onCall}
      waits={!o.info}
      front={o.device}
      locked={locked}
      by={alone ? "Your agent pays" : undefined}
      sum={
        r?.kind === "disallow" ? [<span className="word">No allowance</span>, "for your agent"]
        : r?.kind === "swap" ? [<>{r.amount} <small>XLM</small></>, r.title, r.to]
        : [<>{r?.amount} <small>{r?.asset}</small></>, alone ? `to ${who}` : `each time, only to ${who}`, alone ? undefined : r?.to]
      }
      end={{
        landed: alone ? "Paid." : r?.kind === "disallow" ? "It’s off." : "It’s set.",
        refused: over ? "Over its limit." : undefined,
        line: alone ? `${r!.amount} ${r!.asset} to ${who}${r!.phase === "refused" ? ". Your account said no" : ", without your Orak"}` : r?.kind === "allow" ? "Now it pays alone, up to that" : undefined,
        go: alone ? again("Again") : r?.kind === "allow" && r.phase === "landed" && r.to === shop?.address ? <><Link to="/app/agent" className="btn primary big">Give it a task</Link>{again("Done", true)}</> : again("Done"),
      }}
      slip={(pick) => (
        <>
          {!o.info ? <SlipWait error={error} /> : a ? (
            <AllowSet info={o.info!} friends={friends} mine={mine} works={works} ready={ready} says={locked ? "Type your PIN" : undefined} error={error} onPay={(amount) => go(() => agentPay(a.recipients[0], amount, a.asset, a.recipients[0] === ALICE ? "Alice" : undefined))} onOff={() => (locked ? pick() : go(removeAllowance))} />
          ) : (
            <AllowForm draft={draft} set={(p) => setDraft((d) => ({ ...d, ...p }))} friends={friends} agent={me ? { name: "This browser", address: me } : undefined} ready={ready} label={locked ? "Type your PIN" : !o.device?.keys ? "Starting the Orak" : "Ask the Orak"} error={error} onSubmit={() => (locked ? pick() : go(() => setAllowance({ ...draft, label: named(draft.to) })))} />
          )}
          {o.toppingUp ? <Cost topping /> : <p className="fee">{o.info ? `${fmtLeft(o.info.balanceXlm)} XLM in the account` : "\u00a0"}</p>}
        </>
      )}
    />
  );
}
