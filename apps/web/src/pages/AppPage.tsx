// The account app: every screen stands on one table with the Orak on it.
//   /app            what it holds, what each key may still spend today, and what moved, from the public testnet RPC
//   /app/send       a payment the Orak must approve: a USB or QEMU Orak through the bridge, or this browser's software Orak
//   /app/allowance  what an agent may pay, whom, and how much; /app/agent gives this browser's own agent something to do
//   /app/friends    who can lock this account and bring it back, and the new Orak that asks them
//   /app/treasury   an account three Oraks share; /app/move brings an old account's XLM in
//   /app/approvals  the approval in progress, what this browser's Orak did, and every story from the recorded testnet runs
// Accounts are read straight from the RPC, so nothing here waits for the bridge. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { usePoll, type Status } from "../api";
import { AppBar, type Signer } from "../app/Bar";
import { Purse, Sheet, type Vault } from "../app/Home";
import { Icons } from "../components/kit";
import { AnimatePresence, EASE_OUT, m } from "../components/motion";
import { STATS } from "../data";
import { MOVED, SOFT, browserAccount, browserTreasury, readAccount, recordInUse, useLive } from "../live";
import { DEMO, RENDER, Table, type Call } from "../table/Table";
import { useMedia, useTall } from "../table/useTall";
import "../orak/orak.css";
import "../app/app.css";

const Send = lazy(() => import("../app/Send"));
const Seat = lazy(() => import("../app/Seat"));
const SoftAllow = lazy(() => import("../orak/SoftAllow"));
const SoftAgent = lazy(() => import("../orak/SoftAgent"));
const MoveIn = lazy(() => import("../app/MoveIn"));
const Friends = lazy(() => import("../app/Friends"));
const Treasury = lazy(() => import("../orak/Treasury"));
const Approvals = lazy(() => import("../app/Approvals"));
const CableSend = lazy(() => import("../app/Cable").then((x) => ({ default: x.CableSend })));
const CableAllow = lazy(() => import("../app/Cable").then((x) => ({ default: x.CableAllow })));

// ------------------------------------------------------------------ the app
const REST: Call = { at: "still" };
const HOME: Call = { at: "still", chip: DEMO, room: [240, 286] };
const NEEDS: Record<string, string> = { send: "Sending takes", allowance: "An allowance takes", treasury: "A treasury takes", move: "Moving in takes" };
const TITLES = { overview: "Overview", send: "Send", approvals: "Approvals", allowance: "Allowance", agent: "Agent", treasury: "Treasury", move: "Move in", friends: "Friends" } as const;
export default function AppPage() {
  const loc = useLocation();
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
  // an Orak behind the bridge is asked there, and answers under Approvals
  const bridged = !!cable && ((view === "send" && !shared) || view === "allowance");
  const asks = view === "approvals" || bridged || view === "agent" || view === "friends" || (view !== "overview" && !!mine); // a new Orak without an account asks friends for one
  // money calls: everything but the call steps back
  const calling = asks && call.at !== "still" && !call.past;
  useEffect(() => {
    document.documentElement.toggleAttribute("data-call", calling);
    return () => document.documentElement.removeAttribute("data-call");
  }, [calling]);
  const signer: Signer = cable ? { tone: cable.kind === "qemu" ? "soft" : "on", says: cable.kind === "qemu" ? "QEMU Orak" : "Orak on USB", title: cable.address } : mine && !real ? { tone: "soft", says: "Software Orak" } : { tone: "off", says: "" };
  const [needs, room] = useTall(), big = useMedia("(min-width: 480px)"); // the balance grows with the window
  const signs = vault?.key === "mine" || shared || (vault?.key === "bridge" && !!cable);
  return (
    <>
      <AppBar deck signer={signer} seat={real ? <Suspense fallback={null}><Seat /></Suspense> : undefined} />
      <main className={"app at-" + view}>
        {vault && (
          <>
            <Table call={asks ? call : { ...HOME, ...(real || cable ? { chip: RENDER } : {}), room: view === "overview" ? [big ? 330 : 240, 286] : [104, room] }} className="desk" bell={asks && view !== "agent" && view !== "move" && view !== "friends" && !call.past} onPick={asks ? pickUp : undefined}>
              <div className="desk-in">
                <h1 className="sr">{TITLES[view]}</h1>
                <AnimatePresence mode="wait" initial={false}>
                  {view === "overview" ? (
                    <m.div key="home" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }}>
                      <Purse key={vault.id} vaults={vaults} vault={vault} onPick={(v) => pick(v.key)} acc={acc} again={again} signs={signs} treasury={!!mine && !team} />
                    </m.div>
                  ) : asks ? (
                    <Suspense key={view === "send" && shared ? "team" : view} fallback={null}>
                      {view === "approvals" ? <Approvals onCall={onCall} />
                      : bridged ? (view === "send" ? <CableSend signer={cable!} onCall={onCall} /> : <CableAllow signer={cable!} acc={acc} onCall={onCall} />)
                      : view === "allowance" ? <SoftAllow onCall={onCall} />
                      : view === "agent" ? <SoftAgent onCall={onCall} />
                      : view === "move" ? <MoveIn onCall={onCall} />
                      : view === "friends" ? <Friends onCall={onCall} />
                      : view === "treasury" || shared ? <Treasury onCall={onCall} onOpened={() => (setHere((h) => ({ ...h, team: browserTreasury() })), pick("treasury"))} />
                      : <Send onCall={onCall} />}
                    </Suspense>
                  ) : (
                    <m.div key="none" ref={needs} className="desk-type" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                      <h2 className="h1 needs">{NEEDS[view]} an Orak.</h2>
                      <div className="desk-go"><Link to="/try" className="btn primary big has-disc">Open one here <span className="btn-disc">{Icons.arrow}</span></Link>{view !== "treasury" && <Link to="/start" className="btn on-deck big">Connect yours</Link>}</div>
                    </m.div>
                  )}
                </AnimatePresence>
              </div>
            </Table>
            {view === "overview" && <Sheet key={vault.id} vault={vault} acc={acc} signs={signs} />}
          </>
        )}
      </main>
    </>
  );
}
