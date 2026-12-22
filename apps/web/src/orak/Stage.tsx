// The signing stage: the laptop's panel, the Orak, and the account on testnet with its two locks. While you hold, both
// signatures draw as copper tracks from the Orak to their locks: one thin track for ed25519 (64 bytes), a bundle for
// ML-DSA-65 (3,309 bytes). The hold is the firmware's own hold; the rest follows the real transaction.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState, type ReactNode } from "react";
import { m, useMotionValueEvent, useReducedMotion, useSpring, type MotionValue } from "motion/react";
import { Icons } from "../components/kit";
import { Landed } from "../components/motion";
import { fmtXlm, shortAddr, shortHash } from "../data";
import type { SoftDevice } from "./engine";
import { why, type Run, type State } from "./store";
import "./orak.css";

export function useMedia(q: string) {
  const [on, set] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => set(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [q]);
  return on;
}

/** How far each signature's track has got: the hold draws the first half, the transaction the rest. */
function useTracks(dev: SoftDevice | null, run: Run | null): [MotionValue<number>, MotionValue<number>] {
  const calm = { stiffness: 260, damping: 34, restDelta: 0.001 };
  const ed = useSpring(0, calm);
  const pq = useSpring(0, calm);
  const still = useReducedMotion();
  const phase = run?.phase;
  const halves = run?.halves;
  const go = (a: number, b: number) => (still ? (ed.jump(a), pq.jump(b)) : (ed.set(a), pq.set(b)));
  useEffect(() => {
    if (phase === "signed") go(0.8, 0.7);
    else if (phase === "sent") halves ? go(halves.ed ? 0.94 : 0.5, halves.pq ? 0.9 : halves.ed ? 0 : 0.5) : go(0, 0);
    else if (phase === "landed") halves ? go(1, 1) : go(0, 0);
    else if (phase === "refused") go(halves?.ed ? 1 : 0.62, halves?.pq ? 1 : halves?.ed ? 0.3 : 0.62);
    else if (phase === "asking" && halves) go(halves.ed ? 0.4 : 0.2, 0);
    else go(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, halves?.ed, halves?.pq]);
  useMotionValueEvent(dev?.hold ?? ed, "change", (h) => {
    if (dev && phase === "review" && !still) go(h * 0.6, h * 0.5);
  });
  return [ed, pq];
}

const strands = Array.from({ length: 7 }, (_, i) => i - 3);
const side = {
  size: [132, 238] as const,
  ed: "M0 92H40L76 56H132",
  pq: strands.map((k) => `M0 ${146 + k * 5}H${44 - k * 3}L${80 - k * 3 - k * 0.5} ${182 + k * 4.5}H132`),
};
const under = {
  size: [320, 72] as const,
  ed: "M112 0V20L80 52V72",
  pq: strands.map((k) => `M${208 + k * 5} 0V20L${240 + k * 4.5} ${52}V72`),
};

function Tracks({ dev, run, below }: { dev: SoftDevice | null; run: Run | null; below: boolean }) {
  const [ed, pq] = useTracks(dev, run);
  const g = below ? under : side;
  const bad = run?.phase === "refused";
  return (
    <svg className={"tracks" + (bad ? " bad" : "")} viewBox={`0 0 ${g.size[0]} ${g.size[1]}`} width={g.size[0]} height={g.size[1]} aria-hidden="true">
      <path className="bed" d={g.ed} />
      {g.pq.map((d) => <path key={d} className="bed" d={d} />)}
      <m.path className="lit ed" d={g.ed} style={{ pathLength: ed }} />
      {g.pq.map((d) => <m.path key={d} className="lit pq" d={d} style={{ pathLength: pq }} />)}
    </svg>
  );
}

type LockState = "wait" | "sign" | "ok" | "bad";
function Lock({ name, bytes, says, state }: { name: string; bytes: string; says: string; state: LockState }) {
  return (
    <div className={"lock " + state}>
      <span className="lock-via" aria-hidden="true">{state === "ok" ? Icons.check : state === "bad" ? Icons.cross : null}</span>
      <div>
        <b>{name}</b>
        <span>{bytes}</span>
      </div>
      <span className="lock-says">{says}</span>
    </div>
  );
}

function locks(run: Run | null): [LockState, string, LockState, string] {
  const p = run?.phase;
  const h = run?.halves;
  if (!run || p === "stopped" || p === "error" || !h) {
    if (p === "review" && run?.review?.mismatch) return ["wait", "Won’t sign", "wait", "Won’t sign"];
    return p === "review" ? ["sign", "Hold", "sign", "Hold"] : ["wait", "Waiting", "wait", "Waiting"];
  }
  if (p === "landed") return ["ok", "Verified", "ok", "Verified"];
  if (p === "refused") {
    if (run.kind === "old") return ["bad", "Old key", "bad", "Old key"];
    if (run.kind === "replay") return ["bad", "Old payment", "bad", "Old payment"];
    return [h.ed ? "ok" : "bad", h.ed ? "Genuine" : "Wrong", h.pq ? "ok" : "bad", run.kind === "steal" ? "Missing" : "Forged"];
  }
  return [h.ed ? "sign" : "bad", h.ed ? "Attached" : "Reused", h.pq ? "sign" : "bad", h.pq ? "Attached" : run.kind === "steal" ? "Missing" : run.kind === "replay" ? "Reused" : "Forged"];
}

export function TxButton({ tx, children }: { tx: { hash: string; explorer: string }; children?: ReactNode }) {
  return <a className="tx-big" href={tx.explorer} target="_blank" rel="noreferrer">{children ?? "See it on testnet"} <span className="mono">{shortHash(tx.hash)}</span> {Icons.ext}</a>;
}

const DONE: Record<string, string> = { passkey: "Passkey added", propose: "The wait has begun", cancel: "Swap cancelled", finish: "The new Orak is in" };

function Verdict({ run }: { run: Run | null }) {
  const p = run?.phase;
  if (!run || p === "asking") return <p className="verdict-idle">{run ? (run.halves ? "The attacker is building the transaction…" : "Building the payment on testnet…") : "The account moves money only when both locks turn."}</p>;
  if (p === "review") return <p className="verdict-idle">{run.review?.mismatch ? "The Orak found a different address in the bytes." : "Nothing is signed yet. It waits for your thumb."}</p>;
  if (p === "signed") return <p className="verdict-idle">Both signatures made{run.signMs !== undefined ? ` in ${run.signMs} ms` : ""}. Sending…</p>;
  if (p === "sent") return <p className="verdict-idle">Sent. The ledger closes about every five seconds.</p>;
  if (p === "error") return <div className="verdict bad" role="alert"><h3>That didn’t go through</h3><p>{run.error}</p></div>;
  if (p === "landed")
    return (
      <Landed className="verdict ok" role="status">
        <h3>{run.amount ? <>{fmtXlm(Number(run.amount))} XLM landed</> : (DONE[run.kind] ?? "Landed")}</h3>
        {run.tx && <TxButton tx={run.tx} />}
      </Landed>
    );
  if (p === "refused")
    return (
      <Landed className="verdict bad" role="status">
        <h3>Refused on chain</h3>
        <p>{why(run.error).replace(/^t/, "T")}. The money never moved.</p>
        {run.tx && <TxButton tx={run.tx}>The failed transaction</TxButton>}
      </Landed>
    );
  return (
    <Landed className="verdict ok" role="status">
      <h3>Nothing was signed</h3>
      <p>{run.review?.mismatch ? "The Orak wouldn’t sign it, so no transaction exists." : "You rejected it on the Orak, so no transaction exists."}</p>
    </Landed>
  );
}

export function AccountPanel({ o, dev, below }: { o: State; dev: SoftDevice | null; below: boolean }) {
  const run = o.run;
  const [a, as, b, bs] = locks(run);
  const lit = run?.phase === "landed" && !!run.halves;
  return (
    <div className="acct">
      <div className="acct-head">
        <div>
          <span className="acct-l">{o.account ? "Your account" : "Your account, soon"}</span>
          <strong className="acct-bal">{o.info ? fmtXlm(Math.round(o.info.balanceXlm * 100) / 100) : "0"}<small> XLM</small></strong>
          {o.account && <a className="mono acct-id" href={`https://stellar.expert/explorer/testnet/contract/${o.account}`} target="_blank" rel="noreferrer">{shortAddr(o.account)} {Icons.ext}</a>}
        </div>
        <img className={"acct-art" + (lit ? " lit" : "")} src="/art/two-locks.webp" alt="" width={800} height={740} />
      </div>
      <div className="locks">
        <Tracks dev={dev} run={run} below={below} />
        <Lock name="ed25519" bytes="Classic, 64 bytes" says={as} state={a} />
        <Lock name="ML-DSA-65" bytes="Post-quantum, 3,309 bytes" says={bs} state={b} />
      </div>
      <div className="acct-foot" aria-live="polite"><Verdict run={run} /></div>
    </div>
  );
}
