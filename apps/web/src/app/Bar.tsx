// The account app's one bar: its own screens in the middle, the Orak that signs at the right. On a phone the screens are at the
// thumb instead. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Icons } from "../components/kit";
import { Pill } from "../components/motion";

const SCREENS: [string, string, ReactNode?][] = [
  ["/app", "Overview", Icons.overview],
  ["/app/send", "Send", Icons.send],
  ["/app/approvals", "Approvals", Icons.queue],
  ["/app/allowance", "Allowance"],
  ["/app/agent", "Agent"],
  ["/app/treasury", "Treasury"],
];
/** From the overview's last key; on a phone here too. */
const FRIENDS: [string, string] = ["/app/friends", "Friends"];
const REST: [string, string][] = [["/device", "Device"], ["/costs", "Costs"], ["/docs", "Docs"]];

export type Signer = { tone: "on" | "soft" | "off"; says: string; title?: string };
export function AppBar({ deck, signer, seat }: { deck?: boolean; signer: Signer; /** a real Orak's own place, once its record is in use */ seat?: ReactNode }) {
  const loc = useLocation(), more = useRef<HTMLDialogElement>(null), [off, setOff] = useState(false);
  useEffect(() => more.current?.close(), [loc.pathname]);
  useEffect(() => {
    const on = () => setOff(scrollY > 24);
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  const link = ([to, label]: (typeof SCREENS)[number]) => <NavLink key={to} to={to} end={to === "/app"} className={({ isActive }) => (isActive ? "on" : "")}>{({ isActive }) => <>{isActive && <Pill id="app-nav" />}{label}</>}</NavLink>;
  return (
    <>
      <header className={"top app-top" + (deck ? " deck" : "") + (off ? " off" : "")}>
        <div className="wrap">
          <Link to="/" className="logo" aria-label="Orak Stellar home">Orak <small>Stellar</small></Link>
          <nav className="nav has-pill" aria-label="Account">{SCREENS.map(link)}</nav>
          <div className="top-right">
            {seat ?? (<>{signer.tone === "off" ? null : <span className={"signer " + signer.tone} title={signer.title}><i />{signer.says}</span>}
            {signer.tone !== "on" && <Link to="/start" className="btn sm"><span>Connect<span className="wide-only"> your Orak</span></span></Link>}</>)}
          </div>
        </div>
      </header>
      <nav className={"tabs" + (deck ? " deck" : "")} aria-label="Account">
        {SCREENS.slice(0, 3).map(([to, label, icon]) => <NavLink key={to} to={to} end={to === "/app"}>{icon}{label}</NavLink>)}
        <button type="button" onClick={() => more.current?.showModal()} aria-haspopup="dialog" className={[...SCREENS.slice(3), FRIENDS].some(([to]) => loc.pathname.startsWith(to)) ? "active" : ""}>{Icons.dots}More</button>
      </nav>
      <dialog ref={more} className="more" aria-label="More" onClick={(e) => e.target === e.currentTarget && more.current?.close()}>
        <nav>{[...SCREENS.slice(3), FRIENDS, ...REST].map(([to, label]) => <Link key={to} to={to} onClick={() => more.current?.close()}>{label}</Link>)}</nav>
      </dialog>
    </>
  );
}
