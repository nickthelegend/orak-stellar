// The account app. Home and Send stand on one table with the Orak on it; the other screens are pages of their own.
//   /app            what it holds, what each key may still spend today, and what moved, from the public testnet RPC
//   /app/send       a payment the Orak must approve: a USB or QEMU Orak through the bridge, or this browser's software Orak
//   /app/allowance  what an agent may pay, whom, and how much; /app/agent gives this browser's own agent something to do
//   /app/treasury   an account three Oraks share
//   /app/approvals  the approval in progress, what this browser's Orak did, and every story from the recorded testnet runs
// Accounts are read straight from the RPC, so nothing here waits for the bridge. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { BRIDGE, api, usePoll, type Pending, type Status } from "../api";
import { AppBar, type Signer } from "../app/Bar";
import { Purse, Sheet, nameFor, type Vault } from "../app/Home";
import { OnChain } from "../app/parts";
import { AnimatePresence, EASE_OUT, m, Pill, ViewFade } from "../components/motion";
import { remember, usePayLink } from "../components/pay-link";
import { AllowForm, AllowSet, type AllowDraft } from "../components/AllowSlip";
import { Slip } from "../components/Slip";
import { Fee, HoldButton, Icons } from "../components/kit";
import { ALICE_ADDRESS, RUNS, STATS, SCREENS, ended, isOrak, nameOf, reason, shotUrl, signerKind, stepName } from "../data";
import { MOVED, SOFT, browserAccount, browserTreasury, readAccount, readRecord, recordInUse, useLive, type AccountInfo, type Live } from "../live";
import { Phone } from "../orak/phone/Phone";
import { setDown, showing } from "../orak/poses";
import { Table, type Call } from "../table/Table";
import "../orak/orak.css";
import "./app.css";
import "../app/app.css";

const Send = lazy(() => import("../app/Send"));
const Seat = lazy(() => import("../app/Seat"));
const SoftAllow = lazy(() => import("../orak/SoftAllow"));
const SoftAgent = lazy(() => import("../orak/SoftAgent"));
const Treasury = lazy(() => import("../orak/Treasury"));
const BONE = "#e4e9e3";
const ALICE = ALICE_ADDRESS;

// ------------------------------------------------------------------ send, through the bridge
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
          {cable && <Link to="/start" className="btn big">Connect yours</Link>}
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
    const log = (readRecord().log ?? []) as { what: string; result: string; tx?: Item["tx"] }[];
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
const REST: Call = { at: "still" };
const HOME: Call = { at: "still", room: [240, 286] };
const TITLES = { overview: "Overview", send: "Send", approvals: "Approvals", allowance: "Allowance", agent: "Agent", treasury: "Treasury" } as const;
export default function AppPage() {
  const loc = useLocation(), nav = useNavigate();
  const st = usePoll<Status>("/api/status", 5000);
  const ok = st.state === "ok" ? st.data : null, cable = ok?.signer ?? null;
  const [here, setHere] = useState(() => ({ mine: browserAccount(), team: browserTreasury(), real: recordInUse() !== SOFT }));
  useEffect(() => {
    const read = () => setHere({ mine: browserAccount(), team: browserTreasury(), real: recordInUse() !== SOFT });
    read();
    addEventListener(MOVED, read); // another Orak took the page over, or an account opened
    return () => removeEventListener(MOVED, read);
  }, [loc.pathname]);
  const { mine, team, real } = here;
  const vaults: Vault[] = [
    mine && { key: "mine", label: "Your account", id: mine },
    mine && team && { key: "treasury", label: "Treasury", id: team },
    ok?.account && ok.account !== mine && { key: "bridge", label: "Orak vault", id: ok.account },
    STATS.vault && ok?.account !== STATS.vault && { key: "demo", label: "Shared demo vault", id: STATS.vault },
  ].filter(Boolean) as Vault[];
  const [picked, pick] = useState<Vault["key"] | null>(null);
  const vault = vaults.find((v) => v.key === picked) ?? vaults[0], shared = vault?.key === "treasury";
  const [acc, again] = useLive(readAccount, vault?.id, 20000);
  const at = loc.pathname.split("/")[2] as keyof typeof TITLES;
  const view = at in TITLES ? at : "overview";
  // each screen starts at its top; a block body, because scrollTo gives a Promise back
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);
  const [{ call, pickUp }, setCall] = useState<{ call: Call; pickUp?: () => void }>({ call: REST });
  const onCall = useCallback((call: Call, pickUp?: () => void) => setCall({ call, pickUp }), []);
  const sends = view === "send" && !shared && !cable && !!mine, onTable = view === "overview" || (view === "send" && !shared && !cable);
  // money calls: everything but the call steps back
  const calling = sends && call.at !== "still";
  useEffect(() => {
    document.documentElement.toggleAttribute("data-call", calling);
    return () => document.documentElement.removeAttribute("data-call");
  }, [calling]);
  const signer: Signer = cable ? { tone: cable.kind === "qemu" ? "soft" : "on", says: cable.kind === "qemu" ? "QEMU Orak" : "Orak on USB", title: cable.address } : mine && !real ? { tone: "soft", says: "Software Orak" } : { tone: "off", says: "" };
  const signs = vault?.key === "mine" || shared || (vault?.key === "bridge" && !!cable);
  const wait = <div className="sending" aria-busy="true" />;
  return (
    <>
      <AppBar deck={onTable} signer={signer} seat={real ? <Suspense fallback={null}><Seat /></Suspense> : undefined} />
      <main className={"app at-" + view}>
        {onTable && vault && (
          <>
            <Table call={sends ? call : view === "overview" ? HOME : REST} className="desk" onPick={pickUp}>
              <div className="desk-in">
                <h1 className="sr">{TITLES[view]}</h1>
                <AnimatePresence mode="wait" initial={false}>
                  {view === "overview" ? (
                    <m.div key="home" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }}>
                      <Purse key={vault.id} vaults={vaults} vault={vault} onPick={(v) => pick(v.key)} acc={acc} again={again} signs={signs} treasury={!!mine && !team} />
                    </m.div>
                  ) : mine ? (
                    <Suspense key="send" fallback={null}><Send onCall={onCall} /></Suspense>
                  ) : (
                    <m.div key="none" className="desk-type" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                      <h1>Sending takes <br />an Orak.</h1>
                      <div className="desk-go"><Link to="/try" className="btn primary big has-disc">Open one here <span className="btn-disc">{Icons.arrow}</span></Link><Link to="/start" className="btn on-deck big">Connect yours</Link></div>
                    </m.div>
                  )}
                </AnimatePresence>
              </div>
              {view === "overview" && <span className="soft-chip desk-chip">Render</span>}
            </Table>
            {view === "overview" && <Sheet key={vault.id} vault={vault} acc={acc} signs={signs} />}
          </>
        )}
        {!onTable && (
          <div className={"app-content at-" + (view === "approvals" ? view : "send long-h")}>
            <h1 className="h-app">{TITLES[view]}</h1>
            <ViewFade id={view}>
              {view === "send" && !shared && <CableSend signer={cable} />}
              {view === "allowance" && <Allow mine={!!mine} acc={acc} />}
              {view === "agent" && (mine ? <Suspense fallback={wait}><SoftAgent /></Suspense> : <Navigate to="/app/allowance" replace />)}
              {view === "treasury" && !mine && <NoOrak says="A treasury takes an Orak." cable={false} />}
              {((view === "treasury" && mine) || (view === "send" && shared)) && <Suspense fallback={wait}><Treasury onOpened={() => (setHere((h) => ({ ...h, team: browserTreasury() })), pick("treasury"))} /></Suspense>}
              {view === "approvals" && <Approvals />}
            </ViewFade>
          </div>
        )}
      </main>
    </>
  );
}
