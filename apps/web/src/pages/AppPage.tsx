// The account app: the accounts and their screens at the left, one screen at the right.
//   /app            what it holds, what each key may still spend today, and what moved, from the public testnet RPC
//   /app/send       a payment the Orak must approve: a USB or QEMU Orak through the bridge, or this browser's software Orak
//   /app/allowance  what an agent may pay, whom, and how much; /app/agent gives this browser's own agent something to do
//   /app/treasury   an account three Oraks share
//   /app/approvals  the approval in progress, what this browser's Orak did, and every story from the recorded testnet runs
// Accounts are read straight from the RPC, so nothing here waits for the bridge. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Navigate, useLocation, useNavigate } from "react-router-dom";
import { BRIDGE, api, usePoll, type Pending, type Status } from "../api";
import { AnimatePresence, CountUp, EASE_OUT, m, Pill, ViewFade } from "../components/motion";
import { TopBar } from "../components/Shell";
import { remember, usePayLink } from "../components/pay-link";
import { AllowForm, AllowSet, type AllowDraft } from "../components/AllowSlip";
import { Slip } from "../components/Slip";
import { Fee, HoldButton, Icons, Mark } from "../components/kit";
import { RUNS, STATS, SCREENS, ended, fmtLeft, fmtXlm, isOrak, nameOf, reason, shortAddr, shotUrl, signerKind, stepName } from "../data";
import { browserAccount, browserTreasury, readAccount, readActivity, useLive, type AccountInfo, type Live } from "../live";
import { Phone } from "../orak/phone/Phone";
import { atRest, setDown, showing } from "../orak/poses";
import "../orak/orak.css";
import "./app.css";

const SoftSend = lazy(() => import("../orak/SoftSend"));
const SoftAllow = lazy(() => import("../orak/SoftAllow"));
const SoftAgent = lazy(() => import("../orak/SoftAgent"));
const Treasury = lazy(() => import("../orak/Treasury"));
const BONE = "#e4e9e3", DECK = "#0b231d";
const ALICE = (RUNS.find((r) => r.id.startsWith("2-"))?.steps[1]?.device as any)?.[0]?.review?.to as string | undefined;
const nameFor = (a: string) => (a === ALICE ? "Alice" : shortAddr(a));

export interface Vault { key: "mine" | "treasury" | "bridge" | "demo"; label: string; id: string }
const OnChain = ({ href, hash, small }: { href: string; hash: string; small?: boolean }) => <a className={"on-chain" + (small ? " small" : "")} href={href} target="_blank" rel="noreferrer" title={hash} aria-label={small ? "On chain" : undefined}>{!small && "On chain "}{Icons.ext}</a>;

// ------------------------------------------------------------------ overview
/** What one key may still spend today: the ring is what is left. `to`: where it is set. */
function Allowance({ name, left, cap, says, asset = "XLM", to }: { name: string; left?: number; cap?: number; says?: string; asset?: string; to?: string }) {
  const C = 2 * Math.PI * 26, part = left === undefined ? 1 : cap ? left / cap : 0;
  return (
    <li className={says === "None" ? "none" : ""} title={cap ? `${fmtXlm(cap - (left ?? 0))} of ${fmtXlm(cap)} ${asset} spent today` : undefined}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="26" />
        {says !== "None" && <m.circle cx="32" cy="32" r="26" className="left" strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - part) }} transition={{ duration: 0.9, ease: EASE_OUT }} transform="rotate(-90 32 32)" />}
      </svg>
      <span>{to ? <Link to={to}>{name} {Icons.arrow}</Link> : name}</span>
      {left === undefined ? <strong>{says}</strong> : <strong title={`${fmtXlm(left)} ${asset}`}>{fmtLeft(left)} <small>{asset} left today</small></strong>}
    </li>
  );
}

function Overview({ vault, acc, again, signs }: { vault: Vault; acc: Live<AccountInfo>; again: () => void; /** an Orak here can sign for it */ signs: boolean }) {
  const [act, actAgain] = useLive(readActivity, vault.id, 45000);
  const nav = useNavigate();
  const [copied, setCopied] = useState(false);
  const a = acc.state === "ok" ? acc.data : null;
  const wait = a?.rotation ? Math.max(0, Math.ceil((a.rotation.eta - Date.now() / 1000) / 60)) : 0;
  const quiet = act.state === "error" || (act.state === "ok" && !act.data.length);
  const recorded = quiet && vault.key !== "mine" ? RUNS.flatMap((r) => r.steps.map((s, i) => ({ s, r, i }))).filter((x) => x.s.tx && isOrak(x.s) && x.r.id !== "0-setup").slice(-5).reverse() : [];
  return (
    <div className="over">
      <section className="purse deck">
        <div className="purse-in">
          <span>{vault.label}</span>
          {acc.state === "error" ? (
            <div className="purse-err"><b>Testnet didn’t answer.</b><p>{acc.error}</p><button className="btn on-deck" onClick={again}>Try again</button></div>
          ) : (
            <strong aria-busy={!a}>{a ? <CountUp value={a.balanceXlm} format={(n) => Math.floor(n).toLocaleString("en-US")} /> : <i className="skeleton" />}<small>XLM</small></strong>
          )}
          <div className="purse-do">
            <button className="btn primary big" onClick={() => nav("/app/send")}>Send</button>
            <button className="btn on-deck big" onClick={() => (void navigator.clipboard?.writeText(vault.id), setCopied(true), setTimeout(() => setCopied(false), 1600))} title={vault.id}>{copied ? "Address copied" : "Receive"}</button>
            <a className="on-chain" href={`https://stellar.expert/explorer/testnet/contract/${vault.id}`} target="_blank" rel="noreferrer" title={vault.id}>On chain {Icons.ext}</a>
          </div>
        </div>
        <Phone className="purse-orak" dev={null} shut open={atRest} closed={atRest} ground={DECK} chip="Render" />
      </section>
      {a && (
        <ul className="allow" aria-label="What each key may spend">
          <Allowance name="Orak" says={a.oraks.length > 1 ? `${a.threshold} of ${a.oraks.length} sign` : "Any amount"} />
          {a.passkey ? <Allowance name="Passkey" left={Math.max(0, a.dailyLimitXlm - a.spentToday.passkeyXlm)} cap={a.dailyLimitXlm} /> : <Allowance name="Passkey" says="None" />}
          {a.agent ? <Allowance name="AI agent" left={Math.max(0, a.agent.perDay - a.spentToday.agent)} cap={a.agent.perDay} asset={a.agent.asset} to={signs ? "/app/allowance" : undefined} /> : <Allowance name="AI agent" says="None" to={signs ? "/app/allowance" : undefined} />}
          {a.rotation ? <Allowance name="New Orak" says={wait ? `In ${wait} min` : "Ready"} /> : <li className="none"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" /><path d="M32 18v15l9 6" /></svg><span>New Orak</span><strong>{Math.round(a.timelockSecs / 60)} <small>min wait</small></strong></li>}
        </ul>
      )}
      {act.state === "ok" && act.data.length > 0 ? (
        <section className="moved">
          <h2>Today</h2>
          <ul>
            {act.data.slice(0, 6).map((e) => (
              <li key={e.tx + e.amountXlm + e.direction}>
                <i className={e.direction} aria-hidden="true">{e.direction === "out" ? Icons.send : Icons.receive}</i>
                <b title={e.direction === "out" ? e.to : e.from}>{nameFor(e.direction === "out" ? e.to : e.from)}</b>
                <time dateTime={e.at}>{new Date(e.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</time>
                <strong className={e.direction}>{e.direction === "out" ? "−" : "+"}{fmtXlm(e.amountXlm)}</strong>
                <OnChain href={e.explorer} hash={e.tx} small />
              </li>
            ))}
          </ul>
        </section>
      ) : act.state === "loading" ? <section className="moved" aria-busy="true"><h2>Today</h2>{[80, 64, 72].map((w) => <div key={w} className="skeleton" style={{ width: `${w}%`, margin: "26px 0" }} />)}</section>
      : recorded.length > 0 ? (
        <section className="moved">
          <h2>Quiet today. <span className="soft-chip">Recorded earlier</span></h2>
          <ul>
            {recorded.map(({ s, r, i }) => (
              <li key={s.tx!.hash}>
                <i className={ended(s) === "landed" ? "out" : "bad"} aria-hidden="true">{ended(s) === "landed" ? Icons.check : Icons.cross}</i>
                <b title={s.what}>{stepName(r, i)}</b>
                <time dateTime={r.ranAt}>{new Date(r.ranAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time>
                <strong className="word">{ended(s) === "landed" ? "Landed" : "Refused"}</strong>
                <OnChain href={s.tx!.explorer} hash={s.tx!.hash} small />
              </li>
            ))}
          </ul>
        </section>
      ) : act.state === "error" ? <section className="moved"><h2>Today</h2><p className="note-err">{act.error} <button className="quiet" onClick={actAgain}>Try again</button></p></section> : null}
    </div>
  );
}

// ------------------------------------------------------------------ send
function Send({ mine }: { mine: boolean }) {
  const st = usePoll<Status>("/api/status", 4000);
  const signer = st.state === "ok" ? st.data.signer : null;
  if (!signer && mine) return <Suspense fallback={<div className="sending" aria-busy="true" />}><SoftSend /></Suspense>;
  return <CableSend signer={signer} />;
}
function CableSend({ signer }: { signer: Status["signer"] | null }) {
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = usePayLink(), asked = link.asked;
  useEffect(() => {
    if (asked) setTo(asked.to), setAmount(asked.req.amount ?? "");
  }, [asked]);
  const nav = useNavigate();
  const submit = async () => {
    setErr(null);
    setBusy(true);
    try {
      await api<Pending>("/api/send", { method: "POST", body: JSON.stringify({ to, amount, asset: asked?.asset, label: asked?.shop?.domain }) });
      if (asked) void remember(asked);
      nav("/app/approvals");
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!signer) return <NoOrak says="Sending takes an Orak." />;
  return (
    <div className="sending on-bone">
      <Phone className="sending-orak soft-edge" dev={null} open={showing} closed={showing} ground={BONE} chip={signer.label} />
      <div className="sending-slip">
        <Slip to={to} amount={amount} onTo={(t) => (link.error && link.clear(), setTo(t))} onAmount={setAmount} friend={ALICE ? { name: "Alice", address: ALICE } : undefined} asked={asked} onLink={link.open} onForget={() => (link.clear(), setTo(""), setAmount(""))} onSubmit={submit} busy={busy} ready={!link.reading} label={link.reading ? "Reading the link" : busy ? "Asking the Orak" : "Ask the Orak"} error={link.error ?? err} />
      </div>
    </div>
  );
}

/** Nothing here signs yet: the recorded phone, and the way to an Orak. */
function NoOrak({ says, cable = true }: { says: string; cable?: boolean }) {
  const review = SCREENS.find((s) => s.file.includes("2-honest-review"));
  return (
    <div className="sending on-bone">
      <Phone className="sending-orak soft-edge none" dev={null} picture={review && shotUrl(review.file)} describe={review?.what} open={showing} closed={showing} ground={BONE} chip="Recorded" />
      <div className="sending-slip">
        <div className="sending-none">
          <h2>{says}</h2>
          <Link to="/try" className="btn primary big has-disc">Open one here <span className="btn-disc">{Icons.arrow}</span></Link>
          {cable && <Link to="/start" className="btn big">Plug yours in</Link>}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ an agent's allowance
function Allow({ mine, acc }: { mine: boolean; acc: Live<AccountInfo> }) {
  const st = usePoll<Status>("/api/status", 4000);
  const signer = st.state === "ok" ? st.data.signer : null;
  if (!signer && mine) return <Suspense fallback={<div className="sending" aria-busy="true" />}><SoftAllow /></Suspense>;
  return <CableAllow signer={signer} acc={acc} />;
}
function CableAllow({ signer, acc }: { signer: Status["signer"] | null; acc: Live<AccountInfo> }) {
  const [draft, setDraft] = useState<AllowDraft>({ to: ALICE ?? "", each: "5", day: "12", asset: "XLM", key: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const ask = async (body: object) => {
    setErr(null);
    setBusy(true);
    try {
      await api<Pending>("/api/allowance", { method: "POST", body: JSON.stringify(body) });
      nav("/app/approvals");
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const info = acc.state === "ok" ? acc.data : null, friends = ALICE ? [{ name: "Alice", address: ALICE }] : [];
  if (!signer) return <NoOrak says="An allowance takes an Orak." />;
  return (
    <div className="sending on-bone">
      <Phone className="sending-orak soft-edge" dev={null} open={showing} closed={showing} ground={BONE} chip={signer.label} />
      <div className="sending-slip">
        {info?.agent ? <AllowSet info={info} friends={friends} busy={busy} onOff={() => void ask({ off: true })} error={err} />
        : <AllowForm draft={draft} set={(p) => setDraft((d) => ({ ...d, ...p }))} friends={friends} busy={busy} ready={!!info} label={busy ? "Asking the Orak" : "Ask the Orak"} error={err ?? (acc.state === "error" ? acc.error : null)} onSubmit={() => void ask({ ...draft, label: draft.to === ALICE ? "Alice" : undefined })} />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ approvals
/** The request a USB or QEMU Orak is looking at right now. */
function useNow() {
  const p = usePoll<Pending | null>("/api/pending", 1000);
  const st = usePoll<Status>("/api/status", 5000);
  const d = p.state === "ok" ? p.data : null;
  const qemu = st.state === "ok" && st.data.signer?.kind === "qemu";
  const [n, setN] = useState(0);
  const watch = !!d && qemu;
  useEffect(() => {
    if (!watch) return;
    const t = setInterval(() => setN((x) => x + 1), 900);
    return () => clearInterval(t);
  }, [watch]);
  return { d, qemu, screen: watch ? `${BRIDGE}/api/screen.png?n=${n}` : undefined };
}
const STAGE = { asking: "Asking the Orak", review: "On the Orak’s screen", submitting: "Sending", done: "Landed", rejected: "Rejected", error: "Failed" } as const;
function Now({ d, qemu }: { d: Pending; qemu: boolean }) {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setMsg(null), [d.id]);
  const r = d.review, go = (path: string) => api(path, { method: "POST" }).catch((e) => setMsg(e.message));
  return (
    <article className={`asking ${d.stage}${r?.mismatch ? " bad" : ""}`} aria-live="polite">
      <span>{STAGE[d.stage]}</span>
      <h2>{!r ? "Reading the request" : r.amount ? `${r.amount} ${r.asset}` : r.title}{r?.to && <small title={r.to}>{r.day ? "each time, to" : "to"} {nameFor(r.to)}</small>}</h2>
      {r?.day && <p>{r.day} {r.asset} a day.</p>}
      {r?.mismatch && <p>The laptop asked for something else.</p>}
      <Fee xlm={d.cost} paid={d.stage === "done" && d.tx?.feeCharged ? Number(d.tx.feeCharged) / 1e7 : undefined} />
      <div className="asking-do">
        {d.stage === "review" && qemu && !r?.mismatch && <HoldButton label="Hold to sign" onDone={() => go("/api/qemu/hold")} />}
        {d.stage === "review" && qemu && <button className="btn big" onClick={() => go("/api/reject")}>Reject</button>}
        {d.stage === "review" && !qemu && <b>Hold # on the Orak.</b>}
        {d.tx && <OnChain href={d.tx.explorer} hash={d.tx.hash} />}
      </div>
      {(d.error ?? msg) && <p className="note-err">{d.error ?? msg}</p>}
    </article>
  );
}

interface Item { name: string; end: "landed" | "refused" | "never"; what: string; tx?: { explorer: string; hash: string }; file?: string }
interface Story { id: string; name: string; items: Item[] }
/** What the software Orak in this browser approved and refused, from its own saved list. */
function mineStory(): Story[] {
  try {
    const log = (JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}").log ?? []) as { what: string; result: string; tx?: Item["tx"] }[];
    return log.length ? [{ id: "mine", name: "Your Orak", items: log.slice(0, 6).map((l) => ({ name: l.what, what: l.what, end: l.result === "landed" ? "landed" : l.result === "refused" ? "refused" : "never", tx: l.tx })) }] : [];
  } catch {
    return [];
  }
}
const RECORDED: Story[] = RUNS.filter((r) => r.id !== "0-setup" && !r.id.startsWith("8-")).map((r) => ({
  id: r.id,
  name: nameOf(r),
  items: r.steps.map((s, i) => ({ name: stepName(r, i), end: ended(s), what: `${s.what}. ${signerKind(s)}${s.simulation?.error ? `. ${reason(s.simulation.error)}` : ""}`, tx: s.tx, file: s.screenshots?.[0] })),
}));
const END = { landed: "Landed", refused: "Refused on chain", never: "Never signed" } as const;

function Approvals() {
  const now = useNow();
  const [filter, setFilter] = useState<"all" | "ok" | "bad">("all");
  const mine = useMemo(mineStory, []);
  const stories = [...mine, ...RECORDED].map((s) => ({ ...s, items: s.items.map((x, i) => ({ ...x, i })).filter((x) => filter === "all" || (x.end === "landed") === (filter === "ok")) })).filter((s) => s.items.length);
  const [at, setAt] = useState<[string, number]>(["2-address-swap", 0]);
  const open = stories.find((s) => s.id === at[0]) ?? stories[0];
  const item = open?.items.find((x) => x.i === at[1]) ?? open?.items[0];
  const live = !!now.d;
  return (
    <div className="aps">
      <div className="aps-list">
        {now.d && <Now d={now.d} qemu={now.qemu} />}
        <div className="seg has-pill" role="tablist" aria-label="Filter approvals">
          {([["all", "All"], ["ok", "Landed"], ["bad", "Stopped"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{filter === k && <Pill id="ap-seg" />}{l}</button>
          ))}
        </div>
        <ul className="stories">
          {stories.map((s) => (
            <li key={s.id} className={s === open ? "open" : ""}>
              <button className="story" aria-expanded={s === open} onClick={() => setAt([s.id, s.items[0].i])}>
                <b>{s.name}</b>
                <span className="dots" role="img" aria-label={`${s.items.filter((x) => x.end === "landed").length} landed, ${s.items.filter((x) => x.end !== "landed").length} stopped`}>{s.items.map((x) => <i key={x.i} className={x.end} />)}</span>
              </button>
              <AnimatePresence initial={false}>
                {s === open && (
                  <m.ol initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: EASE_OUT }}>
                    {s.items.map((x) => (
                      <li key={x.i} className={x === item ? "on" : ""}>
                        <button onClick={() => setAt([s.id, x.i])} aria-pressed={x === item} title={x.what}><i className={x.end} aria-label={END[x.end]} role="img">{x.end === "landed" ? Icons.check : Icons.cross}</i>{x.name}</button>
                        {x.tx ? <OnChain href={x.tx.explorer} hash={x.tx.hash} /> : <span>Never sent</span>}
                      </li>
                    ))}
                  </m.ol>
                )}
              </AnimatePresence>
            </li>
          ))}
        </ul>
      </div>
      <div className="aps-orak on-bone">
        <Phone
          className="soft-edge"
          dev={null}
          picture={now.screen ?? (item?.file && shotUrl(item.file))}
          describe={now.d?.review?.title ?? item?.what}
          shut={live ? !now.screen : !item?.file}
          open={showing}
          closed={setDown}
          ground={BONE}
          light={live ? "ask" : item?.end === "landed" ? "ok" : "bad"}
          chip={live ? (now.qemu ? "QEMU, not the device" : now.d!.signer ?? "Orak") : item?.file ? "Recorded" : "Not asked"}
        />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the app
export default function AppPage() {
  const loc = useLocation();
  const st = usePoll<Status>("/api/status", 5000);
  const ok = st.state === "ok" ? st.data : null;
  const [mine, setMine] = useState(browserAccount);
  const [team, setTeam] = useState(browserTreasury);
  useEffect(() => (setMine(browserAccount()), setTeam(browserTreasury())), [loc.pathname]);
  const vaults: Vault[] = [
    mine && { key: "mine", label: "Your account", id: mine },
    mine && team && { key: "treasury", label: "Treasury", id: team },
    ok?.account && ok.account !== mine && { key: "bridge", label: "Orak vault", id: ok.account },
    STATS.vault && ok?.account !== STATS.vault && { key: "demo", label: "Shared demo vault", id: STATS.vault },
  ].filter(Boolean) as Vault[];
  const [picked, pick] = useState<Vault["key"] | null>(null);
  const vault = vaults.find((v) => v.key === picked) ?? vaults[0];
  // your own accounts keep their balance in the list, whichever one is open
  const own = { mine: useLive(readAccount, mine, 20000), treasury: useLive(readAccount, mine && team, 20000) };
  const other = useLive(readAccount, vault && !(vault.key in own) ? vault.id : undefined, 20000);
  const of = (key?: Vault["key"]) => (key === "mine" || key === "treasury" ? own[key] : other), [acc, again] = of(vault?.key);
  const holds = (v: Vault) => {
    const [x] = of(v.key);
    return (v === vault || v.key in own) && x.state === "ok" ? `${fmtXlm(Math.floor(x.data.balanceXlm))} XLM` : shortAddr(v.id);
  };
  const at = loc.pathname.split("/")[2];
  const view = at === "send" || at === "approvals" || at === "allowance" || at === "agent" || at === "treasury" ? at : "overview";
  const title = { overview: "Overview", send: "Send", approvals: "Approvals", allowance: "Allowance", agent: "Agent", treasury: "Treasury" }[view];
  const nav = useNavigate(), shared = vault?.key === "treasury";
  const signer = ok?.signer;
  const [tone, says] = signer ? (signer.kind === "qemu" ? ["q", "QEMU Orak"] : ["d", "Orak on USB"]) : mine ? ["q", "Software Orak"] : ["x", "No Orak"];
  // each screen starts at its top; a block body, because scrollTo gives a Promise back
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);
  // on a phone the accounts are a strip that scrolls: the chosen one stays in view, however it was chosen
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current!, show = () => {
      const on = el.querySelector(".on")?.getBoundingClientRect(), box = el.getBoundingClientRect();
      if (on) el.scrollLeft += Math.min(0, on.left - box.left) + Math.max(0, on.right - box.right);
    };
    const ro = new ResizeObserver(show);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view, vault?.key, team]);
  const side = [["/app", "Overview", Icons.overview], ["/app/send", "Send", Icons.send], ["/app/approvals", "Approvals", Icons.queue]] as const;
  return (
    <>
      <TopBar />
      <div className="app">
        <aside className="side" aria-label="Account">
          <div ref={strip} className="side-accts" role="radiogroup" aria-label="Which account">
            {vaults.map((v) => (
              <button key={v.key} role="radio" aria-checked={v === vault} className={"side-acct" + (v === vault && !(view === "treasury" && !team) ? " on" : "")} onClick={() => (pick(v.key), (view === "allowance" || view === "agent" || view === "treasury") && nav("/app"))} title={v.id}>
                <b>{v.label}</b>
                <small>{holds(v)}</small>
              </button>
            ))}
            {mine && !team && <button role="radio" aria-checked={view === "treasury"} className={"side-acct new" + (view === "treasury" ? " on" : "")} onClick={() => nav("/app/treasury")}><b>Treasury</b><small>2 of 3 {Icons.plus}</small></button>}
          </div>
          <nav className="side-nav has-pill" aria-label="Account screens">
            {side.map(([to, l, icon]) => <NavLink key={to} end={to === "/app"} to={to}>{({ isActive }) => <>{isActive && <Pill id="side-nav" />}{icon} {l}</>}</NavLink>)}
            <Link to="/costs">{Icons.cost} Costs</Link>
            <Link to="/device">{Icons.screen} Device screens</Link>
          </nav>
          <div className={"side-signer " + tone} title={signer?.address}>
            <span className="side-av" aria-hidden="true"><Mark size={24} /></span>
            <b>{says}</b>
            {!signer && !mine && <Link to="/start">Plug in</Link>}
          </div>
        </aside>
        <main className={"app-content at-" + (view === "allowance" || view === "agent" || view === "treasury" ? "send long-h" : view)}>
          <h1 className={view === "overview" ? "sr" : "h-app"}>{title}</h1>
          <ViewFade id={view}>
            {view === "overview" && vault && <Overview key={vault.id} vault={vault} acc={acc} again={again} signs={vault.key === "mine" || (vault.key === "bridge" && !!signer)} />}
            {view === "send" && !shared && <Send mine={!!mine} />}
            {view === "allowance" && <Allow mine={!!mine} acc={acc} />}
            {view === "agent" && (mine ? <Suspense fallback={<div className="sending" aria-busy="true" />}><SoftAgent /></Suspense> : <Navigate to="/app/allowance" replace />)}
            {view === "treasury" && !mine && <NoOrak says="A treasury takes an Orak." cable={false} />}
            {((view === "treasury" && mine) || (view === "send" && shared)) && <Suspense fallback={<div className="sending" aria-busy="true" />}><Treasury onOpened={() => (setTeam(browserTreasury()), pick("treasury"))} /></Suspense>}
            {view === "approvals" && <Approvals />}
          </ViewFade>
        </main>
      </div>
    </>
  );
}
