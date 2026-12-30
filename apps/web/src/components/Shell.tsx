// Page chrome: the Ledger / Trezor top bar (logo left, links centre, one CTA right), the solder-mask footer, scroll reveal.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Pill } from "./motion";

const LINKS: [string, string][] = [
  ["/#how", "How it works"],
  ["/device", "Device"],
  ["/costs", "Costs"],
  ["/docs", "Docs"],
  ["/app", "App"],
];

export function TopBar({ tone, cta = true }: { tone?: "deck"; cta?: boolean }) {
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState(false); // scrolled away from the top: it needs a ground of its own
  const [away, setAway] = useState(false); // reading on: it steps out of the way, and comes back on the way up
  const loc = useLocation();
  useEffect(() => {
    let last = scrollY;
    const on = () => {
      setOff(scrollY > 24);
      if (Math.abs(scrollY - last) > 6 || scrollY < 24) setAway(scrollY > last && scrollY > 160), (last = scrollY);
    };
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  useEffect(() => setOpen(false), [loc.pathname, loc.hash]);
  return (
    <header className={"top" + (tone ? ` ${tone}` : "") + (off ? " off" : "") + (away && !open ? " away" : "")}>
      <div className="wrap">
        <Link to="/" className="logo" aria-label="Orak Stellar home">
          Orak <small>Stellar</small>
        </Link>
        <nav className={"nav has-pill" + (open ? " open" : "")} aria-label="Main">
          {LINKS.map(([to, label]) =>
            to.startsWith("/#") ? (
              <a key={to} href={to}>{label}</a>
            ) : (
              <NavLink key={to} to={to} className={({ isActive }) => (isActive ? "on" : "")}>{({ isActive }) => <>{isActive && <Pill id="top-nav" />}{label}</>}</NavLink>
            ),
          )}
        </nav>
        <div className="top-right">
          <span className="chip net"><span className="dot" style={{ background: "var(--up)" }} /> Testnet</span>
          {cta && <Link to="/start" className="btn sm cta">Connect your Orak</Link>}
        </div>
        <button className="menu-btn" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            {open ? <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /> : <path d="M2 5h14M2 9h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
          </svg>
        </button>
      </div>
    </header>
  );
}

/** A copper track with vias, the footer's top edge. */
function FootTrack() {
  return (
    <svg className="foot-track" viewBox="0 0 1440 22" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 11H300L318 4H760L778 11H1120L1138 18H1440" fill="none" stroke="#a4532a" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const Brand = () => <span className="logo">Orak <small>Stellar</small></span>;
export function Footer({ big }: { big?: boolean }) {
  if (!big)
    return (
      <footer className="foot small">
        <div className="wrap"><Brand /><nav aria-label="More"><Link to="/device">Device</Link><Link to="/costs">Costs</Link><Link to="/docs">Docs</Link><Link to="/extension">Extension</Link><Link to="/privacy">Privacy</Link></nav></div>
      </footer>
    );
  return (
    <footer className="foot">
      <FootTrack />
      <div className="wrap">
        <div className="foot-col foot-brand" style={{ gap: 14, maxWidth: 380 }}>
          <Brand />
        </div>
        <div className="foot-col">
          <h4>Product</h4>
          <Link to="/try">Try an Orak</Link>
          <Link to="/start">Connect your Orak</Link>
          <Link to="/app">Account</Link>
          <Link to="/device">Device screens</Link>
          <Link to="/extension">Extension for Chrome</Link>
        </div>
        <div className="foot-col">
          <h4>Proof</h4>
          <Link to="/costs">Cost table</Link>
          <Link to="/docs#verify">Verify it yourself</Link>
          <Link to="/app/approvals">Recorded approvals</Link>
        </div>
        <div className="foot-col">
          <h4>Read</h4>
          <Link to="/docs#run">Run it</Link>
          <Link to="/docs#security">Security notes</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/docs#blocked">What isn’t done yet</Link>
        </div>
        <div className="foot-base">
          <span>MIT licensed, © 2026 Nivesh Gajengi</span>
        </div>
      </div>
    </footer>
  );
}

export function Reveal({ children, delay = 0, as: As = "div", className = "" }: { children: ReactNode; delay?: number; as?: any; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const [inView, setIn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) return setIn(true);
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (setIn(true), io.disconnect()), { rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <As ref={ref} className={`reveal ${inView ? "in" : ""} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </As>
  );
}

export function Page({ children, tone, cta, foot }: { children: ReactNode; tone?: "deck"; cta?: boolean; foot?: "big" }) {
  // A block body: window.scrollTo returns a Promise in current Chrome, and React would call it as the cleanup.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <>
      <TopBar tone={tone} cta={cta} />
      <main>{children}</main>
      <Footer big={foot === "big"} />
    </>
  );
}
