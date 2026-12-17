// The account app, in Safe{Wallet}'s layout: a sidebar with the account and its nav, the content to the right.
//   /app            overview: vault card, the four rules with today's usage, activity from the RPC event index
//   /app/send       a payment the Orak must approve (live bridge only)
//   /app/approvals  the approval in progress + every recorded approval from the testnet runs
// Live numbers come from the bridge; without it the page says so and shows the recorded runs.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { BRIDGE, BridgeError, api, usePoll, type Account, type Activity, type Pending, type Status } from "../api";
import { TopBar } from "../components/Shell";
import { Addr, ApprovalCard, DecodedBytes, HoldButton, Icons, VaultCard } from "../components/kit";
import { ALL_STEPS, STATS, fmtXlm, shortAddr, shortHash, shotUrl, signerKind } from "../data";
import "./app.css";

function BridgeDown({ err }: { err: BridgeError }) {
  const setup = /Setup required/.test(err.message);
  return (
    <div className="state">
      <span className={"chip " + (setup ? "gold" : "bad")}><span className="dot" /> {setup ? "Setup required" : "Bridge offline"}</span>
      <h3>{setup ? err.message.replace(/^Setup required:\s*/, "") : "Live data needs the bridge on this computer."}</h3>
      <p className="muted">
        {setup ? <>Run <code>pnpm --filter orak-stellar-demos setup</code> to deploy a testnet account.</> : <>Start it with <code>pnpm bridge</code> (USB Orak) or <code>pnpm bridge:qemu</code> (Espressif QEMU, not the device). The recorded testnet runs are under Approvals.</>}
      </p>
    </div>
  );
}

function Skel({ rows = 3 }: { rows?: number }) {
  return <div className="grid" style={{ gap: 12 }} aria-busy="true">{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ width: `${90 - i * 14}%` }} />)}</div>;
}

function Meter({ used, cap, label }: { used: number; cap: number; label: string }) {
  const pct = cap > 0 ? Math.min(100, (used / cap) * 100) : 0;
  return (
    <div className="meter">
      <div className="meter-top"><span className="muted">{label}</span><span className="mono">{fmtXlm(used)} / {fmtXlm(cap)} XLM</span></div>
      <div className="meter-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={cap} aria-valuenow={used}><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function Overview() {
  const acc = usePoll<Account>("/api/account", 15000);
  const act = usePoll<Activity[]>("/api/activity", 20000);
  const nav = useNavigate();
  if (acc.state === "loading") return <div className="card pad"><Skel rows={4} /></div>;
  if (acc.state === "error") return <BridgeDown err={acc.error} />;
  const a = acc.data;
  const now = Math.floor(Date.now() / 1000);
  return (
    <div className="app-grid">
      <div className="app-main">
        <VaultCard
          label="Orak vault"
          id={a.id}
          balance={<>{fmtXlm(a.balanceXlm)}<small>XLM</small></>}
          sub={<>Read from testnet RPC at {new Date(a.readAt).toLocaleTimeString()}</>}
          actions={[
            { label: "Send", icon: Icons.send, onClick: () => nav("/app/send") },
            { label: "Receive", icon: Icons.receive, onClick: () => navigator.clipboard?.writeText(a.id) },
            { label: "Explorer", icon: Icons.check, href: a.explorer },
          ]}
        />
        <div className="card pad">
          <div className="card-head"><h3>Activity</h3><span className="faint mono">XLM transfers · RPC events, last ~6 days</span></div>
          {act.state === "loading" ? <Skel /> : act.state === "error" ? (
            <p className="down">{act.error.message}</p>
          ) : act.data.length === 0 ? (
            <div className="state center"><img src="/art/empty.png" alt="" width={120} height={120} /><p className="muted">No transfers in the RPC’s event window yet.</p></div>
          ) : (
            <div className="scroll-x">
              <table className="table">
                <thead><tr><th>When</th><th>Counterparty</th><th className="num">Amount</th><th>Tx</th></tr></thead>
                <tbody>
                  {act.data.slice(0, 12).map((e) => (
                    <tr key={e.tx + e.amountXlm + e.direction}>
                      <td className="mono">{new Date(e.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                      <td><Addr a={e.direction === "out" ? e.to : e.from} /><span className="sub">{e.direction === "out" ? "sent to" : "received from"}</span></td>
                      <td className={"num " + (e.direction === "out" ? "" : "up")}>{e.direction === "out" ? "−" : "+"}{fmtXlm(e.amountXlm)}</td>
                      <td><a className="mono" href={e.explorer} target="_blank" rel="noreferrer">{shortHash(e.tx)} ↗</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <aside className="app-side">
        <div className="card pad rules">
          <h3>Rules on this account</h3>
          <div className="rule">
            <span className="rule-k">Signers</span>
            <div>
              <b>{a.threshold} of {a.oraks.length} Orak{a.oraks.length > 1 ? "s" : ""}</b>, each ed25519 + ML-DSA-65
              {a.oraks.map((o) => <div key={o.slot} className="mono faint rule-key">slot {o.slot} · {shortAddr(o.address)} · {o.pqFingerprint}</div>)}
            </div>
          </div>
          <div className="rule">
            <span className="rule-k">Passkey</span>
            <div>
              {a.passkey ? <Meter used={a.spentToday.passkeyXlm} cap={a.dailyLimitXlm} label="spent today without the Orak" /> : <span className="muted">none: every payment needs the Orak</span>}
            </div>
          </div>
          <div className="rule">
            <span className="rule-k">Agent</span>
            <div>
              {a.agent ? (
                <>
                  <Meter used={a.spentToday.agentXlm} cap={a.agent.perDayXlm} label={`agent today · ${fmtXlm(a.agent.perPaymentXlm)} XLM max a payment`} />
                  <div className="faint mono rule-key">may pay {a.agent.recipients.map(shortAddr).join(", ")}</div>
                </>
              ) : <span className="muted">no agent allowance</span>}
            </div>
          </div>
          <div className="rule">
            <span className="rule-k">Recovery</span>
            <div>
              {a.rotation ? (
                <span className="pill wait">key swap for slot {a.rotation.slot} {a.rotation.eta > now ? `lands in ${Math.ceil((a.rotation.eta - now) / 60)} min` : "can be finished"}</span>
              ) : <span className="muted">no key swap pending · timelock {Math.round(a.timelockSecs / 60)} min</span>}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

function Send() {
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
  if (st.state === "error") return <BridgeDown err={st.error} />;
  return (
    <div className="app-grid">
      <form className="card pad send" onSubmit={submit}>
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
        {err && <p className="form-err" role="alert">{err}</p>}
        {signer ? (
          <button className="btn gold" disabled={busy}>{busy ? "Asking the Orak…" : "Ask the Orak to sign"}</button>
        ) : (
          <div className="state">
            <span className="chip bad"><span className="dot" /> Plug in your Orak</span>
            <p className="muted">No Orak is connected, so nothing can be signed. <Link to="/start">Connect one</Link>.</p>
          </div>
        )}
      </form>
      <aside className="app-side">
        <div className="card pad">
          <h3>Who signs</h3>
          {signer ? (
            <p className="muted" style={{ marginTop: 8 }}>
              <span className={"chip " + (signer.kind === "qemu" ? "gold" : "ok")}><span className="dot" /> {signer.label}</span>
              <br /><br />ed25519 <Addr a={signer.address} /> and ML-DSA-65 {signer.pqFingerprint}.
            </p>
          ) : <p className="muted" style={{ marginTop: 8 }}>No signer connected.</p>}
        </div>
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
      meta={<>{d.signer ?? "Orak"} · {d.id}</>}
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
          <figure className="dev">
            <div className="dev-case"><img src={`${BRIDGE}/api/screen.png?n=${n}`} onLoad={() => setTimeout(() => setN((x) => x + 1), 900)} alt="The QEMU Orak's screen, live" width={320} height={480} /></div>
            <figcaption className="mono"><span className="chip gold"><span className="dot" /> Live · Espressif QEMU, not the device</span></figcaption>
          </figure>
        )}
      </div>
      {d.error && <p className="form-err">{d.error}</p>}
      {msg && <p className="form-err">{msg}</p>}
    </ApprovalCard>
  );
}

function Approvals() {
  const [filter, setFilter] = useState<"all" | "ok" | "bad">("all");
  const steps = ALL_STEPS.filter((s) => s.run.id !== "0-setup").filter((s) => filter === "all" || (filter === "ok" ? s.tx?.status === "SUCCESS" : s.expected === "refused"));
  return (
    <div className="grid" style={{ gap: 20 }}>
      <LiveApproval />
      <div className="seg" role="tablist" aria-label="Filter approvals">
        {([["all", "All"], ["ok", "Landed"], ["bad", "Refused"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>
        ))}
        <span className="faint mono seg-note">recorded testnet runs · {STATS.txs} txs</span>
      </div>
      <div className="approvals">
        {steps.map((s, i) => {
          const tone = s.tx?.status === "SUCCESS" ? "ok" : "bad";
          const status = s.tx ? (s.tx.status === "SUCCESS" ? "landed" : "refused on chain") : s.expected === "refused" ? "refused before chain" : "no tx";
          const shot = s.screenshots?.[0];
          return (
            <ApprovalCard
              key={i}
              meta={<>{s.run.title} · {signerKind(s)}</>}
              status={status}
              tone={s.tx ? tone : s.expected === "refused" ? "bad" : "wait"}
              title={s.what}
              actions={s.tx ? <a className="tx-link" href={s.tx.explorer} target="_blank" rel="noreferrer">{shortHash(s.tx.hash)} {Icons.ext}</a> : undefined}
            >
              {shot && <img className="ap-shot" src={shotUrl(shot)} alt={`The Orak's screen for: ${s.what}`} width={96} height={144} loading="lazy" />}
              <span className="mono faint">{s.signer}</span>
              {s.simulation?.error && <span className="mono down ap-err">{s.simulation.error.split("|")[0].slice(0, 140)}</span>}
            </ApprovalCard>
          );
        })}
      </div>
    </div>
  );
}

export default function AppPage() {
  const loc = useLocation();
  const st = usePoll<Status>("/api/status", 5000);
  const ok = st.state === "ok" ? st.data : null;
  const view = loc.pathname.endsWith("/send") ? "send" : loc.pathname.endsWith("/approvals") ? "approvals" : "overview";
  const title = { overview: "Overview", send: "Send", approvals: "Approvals" }[view];
  return (
    <>
      <TopBar />
      <div className="app">
        <aside className="side" aria-label="Account">
          <div className="side-acct">
            <span className="side-av" aria-hidden="true" />
            <div style={{ minWidth: 0 }}>
              <b>Orak vault</b>
              <div className="mono faint side-id">{ok?.account ? shortAddr(ok.account) : STATS.vault ? shortAddr(STATS.vault) : "no account"}</div>
            </div>
          </div>
          <div className={"side-signer " + (ok?.signer ? (ok.signer.kind === "qemu" ? "q" : "d") : "x")}>
            <span className="dot" />
            {ok?.signer ? (ok.signer.kind === "qemu" ? "QEMU Orak · not the device" : "Orak connected") : st.state === "error" ? "Bridge offline" : "No Orak plugged in"}
          </div>
          <nav className="side-nav">
            <NavLink end to="/app">Overview</NavLink>
            <NavLink to="/app/send">Send</NavLink>
            <NavLink to="/app/approvals">Approvals</NavLink>
            <Link to="/costs">Costs</Link>
            <Link to="/device">Device screens</Link>
          </nav>
          <p className="faint mono side-foot">Testnet · Protocol 30</p>
        </aside>
        <main className="app-content">
          <h1 className="h-app">{title}</h1>
          {view === "overview" && <Overview />}
          {view === "send" && <Send />}
          {view === "approvals" && <Approvals />}
        </main>
      </div>
    </>
  );
}
