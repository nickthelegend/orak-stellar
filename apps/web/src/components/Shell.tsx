// Page chrome: the Ledger-style top bar (logo left, links centre, one CTA right), footer, scroll reveal.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="8" y="3" width="16" height="26" rx="4" fill="none" stroke="var(--gold)" strokeWidth="1.8" />
      <rect x="11" y="6.5" width="10" height="13" rx="1.5" fill="var(--gold)" opacity=".22" />
      <path d="M12 9.5h8M12 12.5h8M12 15.5h5" stroke="var(--gold)" strokeWidth="1" opacity=".8" />
      <rect x="11" y="22" width="10" height="3.4" rx="1.7" fill="var(--gold)" />
    </svg>
  );
}

const LINKS: [string, string][] = [
  ["/#how", "How it works"],
  ["/device", "Device"],
  ["/costs", "Costs"],
  ["/docs", "Docs"],
  ["/app", "App"],
];

export function TopBar() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname, loc.hash]);
  return (
    <header className="top">
      <div className="wrap">
        <Link to="/" className="logo" aria-label="Orak Stellar home">
          <Mark /> Orak <small>Stellar</small>
        </Link>
        <nav className={"nav" + (open ? " open" : "")} aria-label="Main">
          {LINKS.map(([to, label]) =>
            to.startsWith("/#") ? (
              <a key={to} href={to}>{label}</a>
            ) : (
              <NavLink key={to} to={to} className={({ isActive }) => (isActive ? "on" : "")}>{label}</NavLink>
            ),
          )}
        </nav>
        <Link to="/start" className="btn gold sm cta">Plug in your Orak</Link>
        <button className="menu-btn" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 9h14M2 13h14" stroke="currentColor" strokeWidth="1.6" /></svg>
        </button>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <div style={{ maxWidth: 360, display: "grid", gap: 12 }}>
          <span className="logo"><Mark /> Orak <small>Stellar</small></span>
          <p>A post-quantum hardware signer for Stellar smart accounts. Testnet only. Built for Stellar Hacks: Full Orbit.</p>
          <p className="faint mono">MIT · © 2026 Nivesh Gajengi</p>
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          <span className="eyebrow">Product</span>
          <Link to="/start">Plug in your Orak</Link>
          <Link to="/app">Account</Link>
          <Link to="/device">The device</Link>
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          <span className="eyebrow">Proof</span>
          <Link to="/costs">Cost table</Link>
          <Link to="/docs#verify">Verify it yourself</Link>
          <Link to="/docs#security">Security notes</Link>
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

export function Page({ children }: { children: ReactNode }) {
  useEffect(() => window.scrollTo(0, 0), []);
  return (
    <>
      <TopBar />
      <main>{children}</main>
      <Footer />
    </>
  );
}
