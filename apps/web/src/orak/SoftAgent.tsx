// The agent at work: what it was asked, every tool it used with what came of it, and what is left of its allowance. The Orak lies shut
// beside it, because it isn't needed: it set the limit once, and the account keeps it. Until this browser's own agent has done something,
// a recorded run of Claude is here, and says so. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { txUrl } from "orak-stellar-sdk/browser";
import type { Step } from "orak-stellar-agent";
import { LOCAL, usePoll } from "../api";
import { Icons, feeXlm } from "../components/kit";
import { fmtLeft, fmtXlm } from "../data";
import { type OnCall } from "../app/Ask";
import { DEMO, RENDER } from "../table/Table";
import { useTall } from "../table/useTall";
import { clearTalk, give, runScript, useTalk, type Brain } from "./agent-run";
import { OnChain } from "./Stage";
import { agentIs, boot, useOrak } from "./store";
import "./agent.css";

const TASKS = ["Read Stellar’s paid page.", "Read Stellar’s paid page three times."];
const chain = (hash: string) => <OnChain tx={{ hash, explorer: txUrl(hash) }} />;

/** One tool call, in the words of what happened. */
function Did({ s }: { s: Step }) {
  const cost = s.price && `${Number(s.price.units) / 1e7} ${s.price.asset}`, host = s.input.url && URL.canParse(s.input.url) ? new URL(s.input.url).host : "a page";
  const [icon, text, how] =
    s.refused ? [Icons.cross, `${/over the allowance/.test(s.says) ? "Over the limit" : /locked it/.test(s.says) ? "Locked by a friend" : "Not allowed"}. Your account said no.`, "bad"]
    : !s.ok ? [Icons.cross, s.says, "bad"]
    : s.tool === "pay_for_page" && s.tx ? [Icons.check, `Paid ${cost}`, "ok"]
    : s.tool === "see_allowance" ? [Icons.cost, "Checked its allowance", ""]
    : [Icons.explorer, cost ? `${host} asks ${cost}` : `Read ${host}`, ""];
  return (
    <>
      {s.first && <li className="talk-did"><i>{Icons.check}</i><span>First payment ever, 0.0000001 USDC</span>{chain(s.first)}</li>}
      <li className={`talk-did ${how}`} title={s.says}><i>{icon}</i><span>{text}</span>{s.tx && chain(s.tx)}</li>
    </>
  );
}

/** Claude Haiku 5.5 on Dec 23 2026, live on testnet, from this page (`pnpm test:browser:agent --claude`; TESTING.md has it): what it was
 *  asked, what it paid, what the account refused, and its own words, as they were. */
const RUN = {
  asked: TASKS[1], says: "I read the paid page twice, not three times. The first two reads cost 0.01 USDC each, and the account then refused the third payment because it would exceed the 0.025 USDC daily limit on your allowance. Only you can change that limit if you want the third read.",
  paid: ["e6cfde7b604f9882c5eb936c519adb18e7414fc31d9b095826132fd060f465b2", "4eed6b0bdb1cca6a3c374367a4a144ac372c33f3c4fd3603eb5d85f4877d2f5d"], refused: "307b731fcd45ad23e9f95273039d9b4e66adc46ca5d155c870efdd3e48e88e17",
};
const Recorded = () => (
  <div className="talk-past">
    <span className="soft-chip">Recorded Dec 23, Claude Haiku 5.5</span>
    <ol className="talk-lines" aria-label="A recorded run of Claude">
      <li className="you">{RUN.asked}</li>
      {RUN.paid.map((h) => <li key={h} className="talk-did ok"><i>{Icons.check}</i><span>Paid 0.01 USDC</span>{chain(h)}</li>)}
      <li className="talk-did bad"><i>{Icons.cross}</i><span>Over the limit. The account said no.</span>{chain(RUN.refused)}</li>
      <li className="agent">{RUN.says}</li>
    </ol>
  </div>
);

export default function SoftAgent({ onCall }: { onCall: OnCall }) {
  const o = useOrak(), t = useTalk();
  const st = usePoll<Brain>(LOCAL ? "/api/agent" : null, 15_000), brain = st.state === "ok" ? st.data : undefined;
  const [task, setTask] = useState(""), [seen, room] = useTall();
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => (void boot(), () => onCall({ at: "still" })), []);
  // the newest line is in view inside the list, also after the window changed; the page moves only if an answer would be out of sight
  const some = t.lines.length > 0;
  useLayoutEffect(() => onCall({ at: "still", chip: o.real ? RENDER : DEMO, room: [104, room] }), [room, o.real]);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const end = () => void (el.scrollTop = el.scrollHeight), ro = new ResizeObserver(end);
    ro.observe(el);
    return () => ro.disconnect();
  }, [some]);
  const was = useRef(t.busy);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
    if (was.current && !t.busy) el?.lastElementChild?.scrollIntoView({ block: "nearest" });
    was.current = t.busy;
  }, [t.lines.length, t.busy]);
  const a = o.info?.agent, mine = !!a && agentIs(a.key), left = a && Math.max(0, a.perDay - o.info!.spentToday.agent);
  const send = (what: string) => (setTask(""), void give(what));
  const ask = (e: FormEvent) => (e.preventDefault(), task.trim() && send(task.trim()));
  const ai = !!brain?.ready, rose = o.feeAsk, past = !t.lines.length && !t.busy && (!mine || (!ai && (!LOCAL || !!brain)));
  const error = t.error ?? o.bootError ?? o.infoError;
  return (
    <div className="desk-slip" ref={seen}>
          <section className="slip talk" aria-busy={t.busy}>
            {mine && <header>
              <Link to="/app/allowance" className="talk-left" title={left ? `${fmtXlm(left)} ${a?.asset}` : undefined}>{left === undefined || left === null ? <i className="skeleton" /> : <b>{fmtLeft(left)}</b>} <span>{a?.asset} left today</span></Link>
              {(t.by ?? (ai || !LOCAL)) && <span className="soft-chip">{t.by === "script" || !LOCAL ? "Script, no AI" : "Claude Haiku 5.5"}</span>}
            </header>}
            {past && <Recorded />}
            {t.lines.length > 0 && (
              <ol ref={list} className="talk-lines" aria-live="polite">
                {t.lines.map((l, i) => (l.who === "tool" ? <Did key={i} s={l.step} /> : <li key={i} className={l.who}>{l.text}</li>))}
                {t.busy && <li className="talk-did wait"><i /><span>{t.by === "script" ? "Next" : "Thinking"}</span></li>}
              </ol>
            )}
            {o.toppingUp && <p className="fee" role="status">Getting more test XLM</p>}
            {rose && <div className="slip-out"><b>{feeXlm(rose.xlm)} XLM fee</b><button type="button" className="btn primary big" onClick={() => rose.answer(true)}>Pay it</button><button type="button" className="btn big" onClick={() => rose.answer(false)}>Stop</button></div>}
            {error && <p className="note-err" role="alert">{error}</p>}
            {!mine ? o.ready && (!o.account || o.info) && (
              <div className="talk-setup">
                <p>Your agent {o.account ? "has no money yet." : "needs an Orak."}</p>
                {o.account ? <Link to="/app/allowance" className="btn primary big has-disc">Set an allowance <span className="btn-disc">{Icons.arrow}</span></Link> : <Link to="/try" className="btn primary big has-disc">Open one here <span className="btn-disc">{Icons.arrow}</span></Link>}
              </div>
            )
            : !brain && LOCAL ? st.state === "error" && <div className="talk-setup"><h2>Setup required</h2><p>The agent runs with <code>pnpm start</code>.</p></div>
            : ai ? (
              <>
                {!t.lines.length && <div className="talk-tasks">{TASKS.map((x) => <button key={x} type="button" className="btn" onClick={() => send(x)} disabled={t.busy || !mine}>{x}</button>)}</div>}
                <form className="talk-ask" onSubmit={ask}>
                  <input value={task} onChange={(e) => setTask(e.target.value)} placeholder="Give it a task" aria-label="Give the agent a task" maxLength={400} readOnly={t.busy} />
                  <button className="btn primary" disabled={t.busy || !task.trim() || !mine} aria-label="Send">{Icons.send}</button>
                </form>
                {!t.busy && t.usd !== undefined && <p className="talk-cost">Claude was asked {t.turns} {t.turns === 1 ? "time" : "times"}, for ${t.usd.toFixed(4)}.</p>}
              </>
            ) : (
              <div className="talk-setup">
                {!t.lines.length && LOCAL && <><h2>Setup required</h2><p>Claude needs <code>ANTHROPIC_API_KEY</code>.</p></>}
                {!t.busy && <button type="button" className={`btn big${LOCAL ? "" : " primary"}`} onClick={() => (clearTalk(), void runScript())} disabled={!mine}>{t.lines.length ? "Run it again" : LOCAL ? "Run a script instead" : "Run the script"}</button>}
                {!LOCAL && !t.busy && <p>Real AI needs <Link to="/docs#run">your own copy</Link>.</p>}
              </div>
            )}
          </section>
    </div>
  );
}
