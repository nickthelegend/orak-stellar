// The account app, in Safe{Wallet}'s layout: a sidebar with the account and its nav, the content to the right.
//   /app            overview: vault card, the rules with today's usage, activity from the RPC event index
//   /app/send       a payment the Orak must approve: a USB or QEMU Orak through the bridge, or this browser's software Orak
//   /app/approvals  the approval in progress, what this browser's Orak did, and every recorded approval from the testnet runs
// Accounts are read straight from the public testnet RPC, so nothing here waits for the bridge.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { BRIDGE, api, usePoll, type Pending, type Status } from "../api";
import { TopBar } from "../components/Shell";
import { Addr, ApprovalCard, DecodedBytes, DeviceScreen, HoldButton, Icons, LimitMeter, Mark, SignerList, StatCell, VaultCard } from "../components/kit";
import { ALL_STEPS, RUNS, STATS, fmtXlm, isOrak, reason, shortAddr, shortHash, shotUrl, signerKind } from "../data";
import { browserAccount, readAccount, readActivity, useLive } from "../live";
import "./app.css";
import { AnimatePresence, CountUp, m, Pill, reveal, useGlide, ViewFade } from "../components/motion";

const SoftSend = lazy(() => import("../orak/SoftSend"));
const whole = (n: number) => String(Math.round(n));

export interface Vault { key: "mine" | "bridge" | "demo"; label: string; id: string; note: string }

function Skel({ rows = 3 }: { rows?: number }) {
  return <div className="grid" style={{ gap: 12 }} aria-busy="true">{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ width: `${90 - i * 14}%` }} />)}</div>;
}

/** What the recorded testnet runs show for the demo vault. Real hashes, labelled as recorded. */
function Recorded() {
  const landed = ALL_STEPS.filter((s) => s.tx?.status === "SUCCESS" && isOrak(s));
  const refused = ALL_STEPS.filter((s) => s.tx?.status === "FAILED");
  const latest = [...landed.slice(-2), ...refused.slice(-1)];
  return (
    <div className="card pad recorded">
      <div className="card-head">
        <h3>Recorded on testnet</h3>
        <span className="faint">{STATS.lastRun ? new Date(STATS.lastRun).toUTCString().slice(5, 16) : ""}</span>
      </div>
      <div className="rec-stats">
        <div className="cell"><span className="cell-l">Transactions</span><span className="big"><CountUp value={STATS.txs} format={whole} /></span></div>
        <div className="cell"><span className="cell-l">Signed by an Orak, none on a board yet</span><span className="big"><CountUp value={STATS.orakApprovals} format={whole} /></span></div>
        <div className="cell"><span className="cell-l">Refused on chain</span><span className="big down"><CountUp value={STATS.refusedOnChain} format={whole} /></span></div>
      </div>
      <div className="grid" style={{ gap: 10 }}>
        {latest.map((s, i) => (
          <m.div key={i} {...reveal(i)}>
          <ApprovalCard
            key={i}
            meta={<>{s.run.title}, {signerKind(s)}</>}
            status={s.tx!.status === "SUCCESS" ? "landed" : "refused on chain"}
            tone={s.tx!.status === "SUCCESS" ? "ok" : "bad"}
            title={s.what}
            actions={<a className="tx-link" href={s.tx!.explorer} target="_blank" rel="noreferrer">{shortHash(s.tx!.hash)} {Icons.ext}</a>}
          />
          </m.div>
        ))}
      </div>
      <Link to="/app/approvals" className="btn sm" style={{ justifySelf: "start" }}>All {STATS.txs} recorded approvals</Link>
    </div>
  );
}

function Overview({ vault }: { vault: Vault }) {
  const [acc, again] = useLive(readAccount, vault.id, 20000);
  const [act, actAgain] = useLive(readActivity, vault.id, 45000);
  const nav = useNavigate();
  if (acc.state === "loading") return <div className="card pad"><Skel rows={4} /></div>;
  if (acc.state === "error") return (
    <div className="grid" style={{ gap: 24 }}>
      <Recorded />
      <div className="card pad retry"><p><b>Live numbers aren’t loading.</b> {acc.error}</p><button className="btn sm" onClick={again}>Try again</button></div>
    </div>
  );
  const a = acc.data;
  const now = Math.floor(Date.now() / 1000);
  return (
    <div className="app-grid">
      <div className="app-main">
        <VaultCard
          label={vault.label}
          id={a.id}
          balance={fmtXlm(a.balanceXlm)}
          unit="XLM"
          sub={<>Live from Stellar testnet, {new Date(a.readAt).toLocaleTimeString()}</>}
          actions={[
            { label: "Send", icon: Icons.send, onClick: () => nav("/app/send") },
            { label: "Copy to receive", icon: Icons.receive, onClick: () => navigator.clipboard?.writeText(a.id) },
            { label: "Explorer", icon: Icons.explorer, href: a.explorer },
          ]}
        >
          <StatCell label="Passkey, without the Orak">
            {a.passkey ? <LimitMeter used={a.spentToday.passkeyXlm} cap={a.dailyLimitXlm} label="spent today" /> : <><span className="big">None</span><span className="muted">Every payment needs the Orak.</span></>}
          </StatCell>
          <StatCell label="Agent allowance">
            {a.agent ? <LimitMeter used={a.spentToday.agentXlm} cap={a.agent.perDayXlm} label={`today, ${fmtXlm(a.agent.perPaymentXlm)} XLM max a payment`} /> : <><span className="big">None</span><span className="muted">No AI agent can pay from here.</span></>}
          </StatCell>
          <StatCell label="Recovery">
            {a.rotation ? (
              <span className="pill wait">key swap for slot {a.rotation.slot} {a.rotation.eta > now ? `lands in ${Math.ceil((a.rotation.eta - now) / 60)} min` : "can be finished"}</span>
            ) : <><span className="big">{Math.round(a.timelockSecs / 60)}<small> min</small></span><span className="muted">wait before a new Orak takes over</span></>}
          </StatCell>
        </VaultCard>
        <div className="card pad">
          <div className="card-head"><h3>Activity</h3><span className="faint">XLM in and out, last 24 hours</span></div>
          {act.state === "loading" ? <Skel /> : act.state === "error" ? (
            <div className="retry"><p className="form-err">{act.error}</p><button className="btn sm" onClick={actAgain}>Try again</button></div>
          ) : act.data.length === 0 ? (
            vault.key === "demo" ? (
              <div className="quiet-day">
                <p className="muted">Quiet today. The latest recorded payments from this vault:</p>
                {ALL_STEPS.filter((x) => x.tx?.status === "SUCCESS" && isOrak(x) && x.run.id !== "0-setup").slice(-4).reverse().map((x) => (
                  <a key={x.tx!.hash} className="qd-row" href={x.tx!.explorer} target="_blank" rel="noreferrer"><span>{x.what}</span><span className="mono">{shortHash(x.tx!.hash)}</span>{Icons.ext}</a>
                ))}
              </div>
            ) : <div className="state center"><img src="/art/empty.webp" alt="" width={150} height={150} /><h3>Quiet for a day</h3><p className="muted">No XLM moved in or out in the last 24 hours.</p></div>
          ) : (
            <div className="scroll-x">
              <table className="table acts">
                <thead><tr><th>When</th><th>Counterparty</th><th className="num">Amount (XLM)</th><th>Tx</th></tr></thead>
                <tbody>
                  {act.data.slice(0, 12).map((e) => (
                    <tr key={e.tx + e.amountXlm + e.direction}>
                      <td>{new Date(e.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                      <td><Addr a={e.direction === "out" ? e.to : e.from} /><span className="sub">{e.direction === "out" ? "sent to" : "received from"}</span></td>
                      <td className={"num " + (e.direction === "out" ? "" : "up")}>{e.direction === "out" ? "−" : "+"}{fmtXlm(e.amountXlm)}</td>
                      <td><a className="mono" href={e.explorer} target="_blank" rel="noreferrer">{shortHash(e.tx)} {Icons.ext}</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <aside className="app-side">
        <div className="card pad">
          <h3 style={{ marginBottom: 14 }}>Signers</h3>
          <SignerList slots={a.oraks} threshold={a.threshold} />
        </div>
        {vault.key === "mine" ? (
          <div className="card pad side-next">
            <h3>Test its limits</h3>
            <Link className="btn" to="/try/attack">Attack this account</Link>
            <Link className="btn" to="/try/rotate">Replace its Orak</Link>
          </div>
        ) : (
          <Link to="/try" className="open-own">
            <b>Open your own</b>
            <span>A real testnet account, with an Orak in this browser. About 30 seconds.</span>
            <span className="btn-disc">{Icons.arrow}</span>
          </Link>
        )}
      </aside>
    </div>
  );
}

function Send({ mine }: { mine: boolean }) {
  const st = usePoll<Status>("/api/status", 4000);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const signer = st.state === "ok" ? st.data.signer : null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await api<Pending>("/api/send", { method: "POST", body: JSON.stringify({ to: to.trim(), amount: amount.trim() }) });
      nav("/app/approvals");
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const review = RUNS.find((r) => r.id.startsWith("2-"))?.steps[1]?.screenshots?.[0];
  if (!signer && mine) return <Suspense fallback={<div className="card pad"><Skel rows={4} /></div>}><SoftSend /></Suspense>;
  if (!signer) return (
    <div className="no-orak">
      <div className="no-orak-copy">
        <h2>Sending takes an Orak.</h2>
        <p className="lede">This browser can be one: the same firmware, a real testnet account, about 30 seconds.</p>
        <div className="hero-cta">
          <Link to="/try" className="btn primary has-disc">Open an Orak here <span className="btn-disc">{Icons.arrow}</span></Link>
          <Link to="/start" className="btn">Plug in your Orak</Link>
        </div>
      </div>
      {review && <DeviceScreen size="sm" src={shotUrl(review)} alt="The Orak's review screen from demo 2: send 20 XLM, read from the bytes" caption="Demo 2, signed on testnet" />}
    </div>
  );
  return (
    <div className="app-grid">
      <form className="card pad send" onSubmit={submit}>
        <fieldset className="send-fields">
        <h3>Send XLM</h3>
        <p className="muted">The Orak will show the destination and amount it decodes from the authorization bytes. Under the daily limit your passkey could send it; this page always asks the Orak.</p>
        <label>
          <span>To</span>
          <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="G… or C… address" spellCheck={false} autoComplete="off" required pattern="[GC][A-Z2-7]{55}" />
        </label>
        <label>
          <span>Amount (XLM)</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="10" inputMode="decimal" required pattern="\d+(\.\d{1,7})?" />
        </label>
        </fieldset>
        {err && <p className="form-err" role="alert">{err}</p>}
        <button className="btn primary" disabled={busy}>{busy ? "Asking the Orak…" : "Ask the Orak to sign"}</button>
      </form>
      <aside className="app-side">
        <div className="card pad">
          <h3 style={{ marginBottom: 14 }}>Who signs</h3>
          <div className="grid" style={{ gap: 12 }}>
            <span className={"chip " + (signer.kind === "qemu" ? "qemu" : "ok")} style={{ justifySelf: "start" }}><span className="dot" /> {signer.label}</span>
            <SignerList slots={[{ slot: 0, address: signer.address, pqFingerprint: signer.pqFingerprint }]} threshold={1} connected={signer.address} />
          </div>
        </div>
        {review && (
          <div className="card pad on-orak">
            <h3>What you will see on the Orak</h3>
            <p className="muted">The destination and amount it decoded, and one decision at the thumb.</p>
            <DeviceScreen size="sm" src={shotUrl(review)} alt="The Orak's review screen from demo 2: send 20 XLM, read from the bytes" caption="Demo 2 on testnet" />
            <HoldButton label="Hold to sign" disabled onDone={() => {}} />
            <span className="faint">Here the hold only works on a connected QEMU Orak, from Approvals.</span>
          </div>
        )}
      </aside>
    </div>
  );
}

function LiveApproval() {
  const p = usePoll<Pending | null>("/api/pending", 1000);
  const st = usePoll<Status>("/api/status", 5000);
  const [msg, setMsg] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => setMsg(null), [p.state === "ok" ? p.data?.id : null]);
  if (p.state !== "ok" || !p.data) return null;
  const d = p.data;
  const qemu = st.state === "ok" && st.data.signer?.kind === "qemu";
  const r = d.review;
  const tone = d.stage === "done" ? "ok" : d.stage === "rejected" || d.stage === "error" ? "bad" : "wait";
  const label = { asking: "asking the Orak", review: "on the Orak’s screen", submitting: "submitting", done: "landed", rejected: "rejected on the Orak", error: "failed" }[d.stage];
  return (
    <ApprovalCard
      meta={<>{d.signer ?? "Orak"}, {d.id}</>}
      status={label}
      tone={tone}
      title={r ? r.title : "Waiting for the Orak to decode the payment"}
      actions={
        <>
          {d.stage === "review" && qemu && !r?.mismatch && (
            <HoldButton label="Hold Sign on the QEMU Orak" onDone={() => api("/api/qemu/hold", { method: "POST" }).catch((e) => setMsg(e.message))} />
          )}
          {d.stage === "review" && qemu && (
            <button className="btn sm" onClick={() => api("/api/reject", { method: "POST" }).catch((e) => setMsg(e.message))}>Reject</button>
          )}
          {d.stage === "review" && !qemu && <span className="muted">Hold Sign on the Orak itself.</span>}
          {d.tx && <a className="tx-link" href={d.tx.explorer} target="_blank" rel="noreferrer">{shortHash(d.tx.hash)} {Icons.ext}</a>}
        </>
      }
    >
      <div className="live-split">
        {r && (
          <DecodedBytes
            tone={r.mismatch ? "bad" : undefined}
            title="What the Orak decoded"
            rows={[["to", r.to, r.mismatch ? "bad" : "ok"], ["amount", `${r.amount} ${r.asset}`], ["network", r.network]]}
            foot={r.mismatch ? "This is not what the laptop asked for. The Orak offers only Reject." : undefined}
          />
        )}
        {qemu && (
          <figure className="dev sm">
            <div className="dev-case"><span className="dev-port" aria-hidden="true" /><div className="dev-bezel"><img src={`${BRIDGE}/api/screen.png?n=${n}`} onLoad={() => setTimeout(() => setN((x) => x + 1), 900)} alt="The QEMU Orak's screen, live" width={320} height={480} /></div></div>
            <figcaption><span className="chip qemu"><span className="dot" /> Live, Espressif QEMU, not the device</span></figcaption>
          </figure>
        )}
      </div>
      {d.error && <p className="form-err">{d.error}</p>}
      {msg && <p className="form-err">{msg}</p>}
    </ApprovalCard>
  );
}

/** What the software Orak in this browser approved and refused, from its own saved list. */
function Mine() {
  const [rows] = useState<any[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}").log ?? [];
    } catch {
      return [];
    }
  });
  if (!rows.length) return null;
  return (
    <section className="card pad mine">
      <div className="card-head"><h3>Your Orak, in this browser</h3><Link to="/try" className="btn sm">Do more</Link></div>
      {rows.slice(0, 6).map((r) => (
        <div key={r.at} className="mine-row">
          <span className={"pill " + (r.result === "landed" ? "ok" : "bad")}>{r.result}</span>
          <span>{r.what}</span>
          {r.tx ? <a className="tx-link" href={r.tx.explorer} target="_blank" rel="noreferrer">{shortHash(r.tx.hash)} {Icons.ext}</a> : <span className="faint">never reached the chain</span>}
        </div>
      ))}
    </section>
  );
}

function Approvals() {
  const glide = useGlide();
  const [filter, setFilter] = useState<"all" | "ok" | "bad">("all");
  const steps = ALL_STEPS.filter((s) => s.run.id !== "0-setup").filter((s) => filter === "all" || (filter === "ok" ? s.tx?.status === "SUCCESS" : s.expected === "refused"));
  return (
    <div className="grid" style={{ gap: 20 }}>
      <LiveApproval />
      <Mine />
      <div className="seg has-pill" role="tablist" aria-label="Filter approvals">
        {([["all", "All"], ["ok", "Landed"], ["bad", "Refused"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{filter === k && <Pill id="ap-seg" />}{l}</button>
        ))}
        <span className="faint seg-note">Recorded testnet runs, {STATS.txs} transactions</span>
      </div>
      {steps.length === 0 && (
        <div className="state center"><img className="float" src="/art/approvals-empty.webp" alt="A 3D render of an aluminium clipboard holding a blank screen" width={110} height={110} /><h3>No approvals match</h3><p className="muted">Nothing in the recorded runs fits this filter.</p></div>
      )}
      <div className="approvals">
        <AnimatePresence mode="popLayout" initial={false}>
        {steps.map((s, i) => {
          const tone = s.tx?.status === "SUCCESS" ? "ok" : "bad";
          const status = s.tx ? (s.tx.status === "SUCCESS" ? "landed" : "refused on chain") : s.expected === "refused" ? "refused before chain" : "no tx";
          const shot = s.screenshots?.[0];
          return (
            <m.div key={`${s.run.id}:${ALL_STEPS.indexOf(s)}`} {...reveal(i)} layout={glide} exit={{ opacity: 0, transition: { duration: 0.14 } }}>
            <ApprovalCard
              meta={<>{s.run.title}, {signerKind(s)}</>}
              status={status}
              tone={s.tx ? tone : s.expected === "refused" ? "bad" : "wait"}
              title={s.what}
              actions={s.tx ? <a className="tx-link" href={s.tx.explorer} target="_blank" rel="noreferrer">{shortHash(s.tx.hash)} {Icons.ext}</a> : undefined}
              shot={shot ? <img src={shotUrl(shot)} alt={`The Orak's screen for: ${s.what}`} width={96} height={144} loading="lazy" /> : undefined}
            >
              {s.simulation?.error && <span className="down" title={s.simulation.error}>{reason(s.simulation.error)}</span>}
            </ApprovalCard>
            </m.div>
          );
        })}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function AppPage() {
  const loc = useLocation();
  const st = usePoll<Status>("/api/status", 5000);
  const ok = st.state === "ok" ? st.data : null;
  const [mine, setMine] = useState(browserAccount);
  useEffect(() => setMine(browserAccount()), [loc.pathname]);
  const vaults: Vault[] = [
    mine && { key: "mine", label: "Your Orak account", id: mine, note: "in this browser" },
    ok?.account && ok.account !== mine && { key: "bridge", label: ok.account === STATS.vault ? "Orak vault" : "Your Orak vault", id: ok.account, note: "on this computer" },
    STATS.vault && ok?.account !== STATS.vault && { key: "demo", label: "Demo vault", id: STATS.vault, note: "from the recorded runs" },
  ].filter(Boolean) as Vault[];
  const [picked, pick] = useState<Vault["key"] | null>(null);
  const vault = vaults.find((v) => v.key === picked) ?? vaults[0];
  const view = loc.pathname.endsWith("/send") ? "send" : loc.pathname.endsWith("/approvals") ? "approvals" : "overview";
  const title = { overview: "Overview", send: "Send", approvals: "Approvals" }[view];
  const signerTone = ok?.signer ? (ok.signer.kind === "qemu" ? "q" : "d") : mine ? "q" : "x";
  const signerText = ok?.signer ? (ok.signer.kind === "qemu" ? "QEMU Orak, not the device" : "Orak connected") : mine ? "Software Orak" : "No Orak plugged in";
  return (
    <>
      <TopBar />
      <div className="app">
        <aside className="side" aria-label="Account">
          <div className="side-accts" role="radiogroup" aria-label="Which account">
            {vaults.map((v) => (
              <button key={v.key} role="radio" aria-checked={v === vault} className={"side-acct" + (v === vault ? " on" : "")} onClick={() => pick(v.key)}>
                <span className="side-av" aria-hidden="true"><Mark size={22} tone="deck" /></span>
                <span style={{ minWidth: 0 }}><b>{v.label}</b><small>{shortAddr(v.id)}, {v.note}</small></span>
              </button>
            ))}
          </div>
          <nav className="side-nav has-pill">
            <NavLink end to="/app">{({ isActive }) => <>{isActive && <Pill id="side-nav" />}{Icons.overview} Overview</>}</NavLink>
            <NavLink to="/app/send">{({ isActive }) => <>{isActive && <Pill id="side-nav" />}{Icons.send} Send</>}</NavLink>
            <NavLink to="/app/approvals">{({ isActive }) => <>{isActive && <Pill id="side-nav" />}{Icons.queue} Approvals</>}</NavLink>
            <Link to="/costs">{Icons.cost} Costs</Link>
            <Link to="/device">{Icons.screen} Device screens</Link>
          </nav>
          <div className={"side-signer " + signerTone}>
            <span className="dot" />
            <div style={{ minWidth: 0 }}>
              <b>{signerText}</b>
              <small>{ok?.signer ? shortAddr(ok.signer.address) : mine ? "in this browser, for trying it" : <Link to="/start">Plug one in</Link>}</small>
            </div>
          </div>
        </aside>
        <main className="app-content">
          <div className="app-head">
            <h1 className="h-app">{title}</h1>
            {view === "approvals" && <Link to="/app/send" className="btn primary sm has-disc">Send <span className="btn-disc">{Icons.arrow}</span></Link>}
          </div>
          <ViewFade id={view}>
            {view === "overview" && (vault ? <Overview key={vault.id} vault={vault} /> : <Recorded />)}
            {view === "send" && <Send mine={!!mine} />}
            {view === "approvals" && <Approvals />}
          </ViewFade>
        </main>
      </div>
    </>
  );
}
