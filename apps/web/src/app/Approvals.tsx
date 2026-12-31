// Every approval, and what the phone showed for it. The Orak lies open in the middle with that screen on it; the stories stand at its
// left, what happened in this one at its right. In a tall window the words are under the phone and the list slides up over it.
// While a USB or QEMU Orak is asked through the bridge, that request has the table. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BRIDGE, api, usePoll, type Pending, type Status } from "../api";
import { Big } from "../components/Big";
import { HoldButton, Icons, feeXlm } from "../components/kit";
import { Later, Pill, Turns, m } from "../components/motion";
import { RUNS, ended, isOrak, nameOf, reason, shotUrl, signerKind, stepName } from "../data";
import { readRecord } from "../live";
import type { LogRow } from "../orak/store";
import { TALL } from "../table/scene";
import { DEMO, RENDER } from "../table/Table";
import { RISE, type OnCall } from "./Ask";
import { useMedia, useTall } from "../table/useTall";
import { nameFor } from "./Home";
import { OnChain } from "./parts";
import "./approvals.css";

// ------------------------------------------------------------------ the request a USB or QEMU Orak is looking at right now
function useNow() {
  const p = usePoll<Pending | null>("/api/pending", 1000), st = usePoll<Status>("/api/status", 5000);
  const d = p.state === "ok" ? p.data : null, qemu = st.state === "ok" && st.data.signer?.kind === "qemu", watch = d?.stage === "review" && qemu;
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!watch) return;
    const t = setInterval(() => setN((x) => x + 1), 900);
    return () => clearInterval(t);
  }, [watch]);
  return { d, qemu, screen: watch ? `${BRIDGE}/api/screen.png?n=${n}` : undefined };
}
const OVER = { done: "Landed.", rejected: "Nothing signed.", error: "Failed." } as const, over = (s: Pending["stage"]): s is keyof typeof OVER => s in OVER;
let closed = ""; // the one that was put away

function Now({ d, qemu, seen, onClose }: { d: Pending; qemu: boolean; seen: (el: HTMLElement | null) => void; onClose: () => void }) {
  const [msg, setMsg] = useState<string | null>(null), r = d.review;
  useEffect(() => setMsg(null), [d.id]);
  const go = (path: string) => api(path, { method: "POST" }).catch((e) => setMsg(e.message));
  const what = r && <>{r.amount ? `${r.amount} ${r.asset}` : r.title}{r.to && ` ${r.day ? "each time, " : ""}to ${nameFor(r.to)}`}</>, err = d.error ?? msg;
  if (over(d.stage)) {
    return (
      <m.div key="over" ref={seen} className={`desk-type done ${d.stage === "done" ? "landed" : d.stage === "error" ? "refused" : "stopped"}`} {...RISE} role="status">
        <h1>{OVER[d.stage]}</h1>
        {what && <p>{what}{d.stage === "done" && d.tx?.feeCharged && <span> · fee {feeXlm(Number(d.tx.feeCharged) / 1e7)}</span>}</p>}
        {d.stage === "error" && err && <p className="note-err">{err}</p>}
        <div className="desk-go"><button type="button" className="btn primary big" onClick={onClose}>All approvals</button>{d.tx && <OnChain href={d.tx.explorer} hash={d.tx.hash} />}</div>
      </m.div>
    );
  }
  return (
    <>
      <m.div key="now" className="claim" {...RISE} aria-live="polite">
        <span>{d.stage === "asking" ? "Asking the Orak" : d.stage === "submitting" ? "Sending" : "You asked for"}</span>
        {r && <Big>{r.amount ? <>{r.amount} <small>{r.asset}</small></> : <span className="word">{r.title}</span>}</Big>}
        {r?.to && <b title={r.to}>{r.day ? "each time, " : ""}to {nameFor(r.to)}{r.day && <>, {r.day} {r.asset} a day</>}</b>}
        {d.stage === "review" ? <h2>{r?.mismatch ? "The phone read something else." : qemu ? "Same on the phone?" : "Same on your Orak? Hold #."}</h2> : <i className="run" aria-hidden="true" />}
        {err && <p className="note-err">{err}</p>}
      </m.div>
      {d.stage === "review" && qemu && (
        <Later key="answer">
          <m.div className="beside ap-answer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6, duration: 0.3 }}>
            {!r?.mismatch && <HoldButton label="Hold to sign" onDone={() => go("/api/qemu/hold")} />}
            <button className="btn big on-deck" onClick={() => go("/api/reject")}>Reject</button>
          </m.div>
        </Later>
      )}
    </>
  );
}

// ------------------------------------------------------------------ the ones that are over
interface Item { i: number; name: string; end: "landed" | "refused" | "never"; what: string; tx?: { explorer: string; hash: string }; /** the screen it showed */ shot?: string; /** what the phone was to it, in a word or two */ chip: string }
interface Story { id: string; name: string; items: Item[] }
const END = { landed: "Landed", refused: "Refused on chain", never: "Never signed" } as const;
/** What the Orak in this browser approved and refused, from its own saved list. */
function mineStory(): Story[] {
  try {
    const log = (readRecord().log ?? []) as LogRow[], asked = (l: LogRow) => /Orak/.test(l.by);
    return log.length ? [{ id: "mine", name: "Your Orak", items: log.slice(0, 8).map((l, i) => ({ i, name: l.what, what: l.what, end: l.result === "stopped" ? "never" : l.result, tx: l.tx, shot: l.shot, chip: l.shot ? DEMO : asked(l) ? "No picture" : "Not asked" })) }] : [];
  } catch {
    return [];
  }
}
const RECORDED: Story[] = RUNS.filter((r) => r.id !== "0-setup" && !r.id.startsWith("8-")).map((r) => ({
  id: r.id,
  name: nameOf(r),
  items: r.steps.map((s, i) => ({ i, name: stepName(r, i), end: ended(s), what: `${s.what}. ${signerKind(s)}${s.simulation?.error ? `. ${reason(s.simulation.error)}` : ""}`, tx: s.tx, shot: s.screenshots?.[0] && shotUrl(s.screenshots[0]), chip: s.screenshots?.[0] ? "Recorded" : isOrak(s) ? "No picture" : "Not asked" })),
}));
const mark = (x: Item) => <i className={x.end} role="img" aria-label={END[x.end]}>{x.end === "landed" ? Icons.check : Icons.cross}</i>;

export default function Approvals({ onCall }: { onCall: OnCall }) {
  const now = useNow(), tall = useMedia(TALL), list = useRef<HTMLDialogElement>(null), [seen, room] = useTall();
  const [, again] = useState(0), d = now.d && now.d.id !== closed ? now.d : null;
  const [filter, setFilter] = useState<"all" | "ok" | "bad">("all");
  const all = useMemo(() => [...mineStory(), ...RECORDED], []);
  const stories = all.map((s) => ({ ...s, items: s.items.filter((x) => filter === "all" || (x.end === "landed") === (filter === "ok")) })).filter((s) => s.items.length);
  const [at, setAt] = useState<[string, number]>(() => (all[0].items[0].shot && all[0].id === "mine" ? ["mine", 0] : ["2-address-swap", 0]));
  const open = stories.find((s) => s.id === at[0]) ?? stories[0], item = open.items.find((x) => x.i === at[1]) ?? open.items[0];
  const line = stories.flatMap((s) => s.items.map((x) => [s.id, x.i] as [string, number])), here = line.findIndex(([s, i]) => s === open.id && i === item.i);
  const step = (by: number) => setAt(line[(here + by + line.length) % line.length]);

  const stage = d?.stage, bad = !!d?.review?.mismatch, says = d ? d.review?.title : `${item.what}. ${item.chip}`;
  useEffect(() => {
    if (!stage) return onCall({ at: "open", past: true, lamp: !item.shot ? "off" : item.end === "landed" ? "ask" : "bad", picture: item.shot, says, chip: tall ? undefined : item.chip, room: [84, 186, 48] });
    const chip = now.qemu ? "QEMU, not the device" : RENDER; // the real one is in your hand
    onCall(over(stage) || stage === "submitting" ? { at: "still", chip, room: [118, over(stage) ? room + 18 : 236] } : { at: now.screen ? "open" : "ringing", lamp: bad ? "bad" : "ask", picture: now.screen, says, chip, room: [118, 236] });
  }, [stage, bad, says, now.screen, now.qemu, item, tall, room]);

  if (d) return <Turns initial={false}><Now key={d.id} d={d} seen={seen} qemu={now.qemu} onClose={() => ((closed = d.id), again((x) => x + 1))} /></Turns>;
  const seg = (
    <div className="seg has-pill" role="group" aria-label="Which approvals">
      {([["all", "All"], ["ok", "Landed"], ["bad", "Stopped"]] as const).map(([k, l]) => (
        <button key={k} type="button" aria-pressed={filter === k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{filter === k && <Pill id="ap-seg" />}{l}</button>
      ))}
    </div>
  );
  const names = (steps?: boolean) => (
    <ul className="ap-names">
      {stories.map((s) => (
        <li key={s.id}>
          <button type="button" aria-current={s === open} onClick={() => setAt([s.id, s.items[0].i])}>
            <b>{s.name}</b>
            <span className="ticks" role="img" aria-label={`${s.items.filter((x) => x.end === "landed").length} landed, ${s.items.filter((x) => x.end !== "landed").length} stopped`}>{s.items.map((x) => <i key={x.i} className={x.end} />)}</span>
          </button>
          {steps && s === open && what}
        </li>
      ))}
    </ul>
  );
  const what = (
    <ol className="ap-steps" aria-label={open.name}>
      {open.items.map((x) => (
        <li key={x.i} className={x === item ? "on" : ""}>
          <button type="button" aria-pressed={x === item} title={x.what} onClick={() => (setAt([open.id, x.i]), list.current?.close())}>{mark(x)}<span>{x.name}{x === item && <small>{END[x.end]}</small>}</span></button>
          {x.tx && <OnChain href={x.tx.explorer} hash={x.tx.hash} small />}
        </li>
      ))}
    </ol>
  );
  if (tall)
    return (
      <>
        <div className="ap-cap">
          <button type="button" className="ap-go" aria-label="The one before" onClick={() => step(-1)}>{Icons.arrow}</button>
          <div role="status">
            <button type="button" className="ap-more" aria-haspopup="dialog" onClick={() => list.current?.showModal()}>{open.name}<span>All</span></button>
            <b>{item.name}</b>
            <p className={item.end}>{END[item.end]} <span>{item.chip}</span>{item.tx && <OnChain href={item.tx.explorer} hash={item.tx.hash} small />}</p>
          </div>
          <button type="button" className="ap-go" aria-label="The next one" onClick={() => step(1)}>{Icons.arrow}</button>
        </div>
        <dialog ref={list} className="ap-all" aria-label="All approvals" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}><div>{seg}{names(true)}</div></dialog>
      </>
    );
  return (
    <div className="ap" style={{ "--rows": stories.length } as CSSProperties}>
      <m.div className="ap-left" {...RISE}>{seg}{names()}</m.div>
      <Later><m.div className={"beside" + (open.items.length > stories.length ? " many" : "")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 0.3 }}>{what}</m.div></Later>
    </div>
  );
}
