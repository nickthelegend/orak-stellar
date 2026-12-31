// What the extension's pages are made of. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import qrcode from "qrcode-generator";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Line } from "../line";
import { onNews, type Orak } from "../db";
import "./look.css";

const icon = (d: ReactNode, size = 18, box = 20) => <svg width={size} height={size} viewBox={`0 0 ${box} ${box}`} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
/** The site's own icons (apps/web/src/components/kit.tsx). */
export const Icons = {
  send: icon(<path d="M10 16V4M5 9l5-5 5 5" />),
  swap: icon(<path d="M5 8l5-5 5 5M5 12l5 5 5-5" />, 16),
  cross: icon(<path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />, 16),
  copy: <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M3 11V4a1 1 0 0 1 1-1h7" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>,
  check: icon(<path d="M4.5 10.5l3.5 3.5 7.5-8" />, 16),
  ext: <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2h6v6M10 2L3 9" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>,
  tab: icon(<path d="M8 4H5.5A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16h9a1.5 1.5 0 0 0 1.5-1.5V12M11.5 4H16v4.5M16 4l-6.5 6.5" />),
};

const NOT_REAL: Partial<Record<Orak["kind"], string>> = { practice: "Practice", emulator: "Emulator" };
/** On a cable, or not. */
export const cabled = (kind?: Orak["kind"]) => kind === "usb" || kind === "emulator";
export function Head({ kind, children }: { kind?: Orak["kind"]; children?: ReactNode }) {
  return (
    <header className="head">
      <span className="logo">Orak</span>
      {kind && NOT_REAL[kind] ? <span className="chip">{NOT_REAL[kind]}</span> : null}
      <span className="chip plain">Testnet</span>
      {children}
    </header>
  );
}
/** The phone on the table. */
export function Phone({ at = "shut" }: { at?: "shut" | "rings" | "bad" }) {
  return (
    <div className={`phone ${at}`} aria-hidden="true">
      <img src="art/shut.webp" alt="" className="on" />
      <img src="art/ring.webp" alt="" className="lit" />
      <img src="art/bad.webp" alt="" className={at === "bad" ? "on" : ""} />
    </div>
  );
}
/** Dark squares on paper, four of them free around. */
export function Qr({ of }: { of: string }) {
  const [n, path] = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(of);
    q.make();
    const n = q.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return [n, d];
  }, [of]);
  return <svg className="qr" viewBox={`-4 -4 ${n + 8} ${n + 8}`} role="img" aria-label="A code for your phone’s camera" shapeRendering="crispEdges"><path d={path} fill="#0e1512" /></svg>;
}

export const short = (a: string) => `${a.slice(0, 5)}…${a.slice(-5)}`;
export const host = (origin: string) => new URL(origin).host;
/** Figures get smaller when there are more of them than there is room for. */
export const fit = (s: string, room: number) => ({ "--fit": Math.min(1, room / s.length) }) as React.CSSProperties;
/** 10,012.4: no more digits than a glance reads, never rounded up. */
export function money(n: number): string {
  const d = n >= 1000 ? 1 : n >= 1 ? 2 : 7, p = 10 ** d;
  return (Math.floor(n * p + 1e-6) / p).toLocaleString("en-US", { maximumFractionDigits: d });
}
export const grouped = (amount: string) => amount.replace(/^\d+/, (n) => n.replace(/\B(?=(\d{3})+$)/g, ","));

export function Copy({ of }: { of: string }) {
  const [did, setDid] = useState(false);
  useEffect(() => {
    const t = did && setTimeout(() => setDid(false), 1400);
    return () => void (t && clearTimeout(t));
  }, [did]);
  return <button type="button" className="copy" title={of} aria-label={`Copy your address ${of}`} onClick={() => void navigator.clipboard.writeText(of).then(() => setDid(true))}>{short(of)} {did ? Icons.check : Icons.copy}</button>;
}

/** Something that is read from the extension's store, and read again whenever any of its pages changed it. */
export function useKept<T>(read: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [x, set] = useState<T>(), look = useCallback(read, deps);
  useEffect(() => {
    let on = true;
    const go = () => void look().then((v) => on && set(() => v));
    go();
    const off = onNews(go);
    return () => ((on = false), off());
  }, [look]);
  return x;
}
/** Draws again whenever something about the Orak on the line changes. */
export function useLine(line: Line | null) {
  const [seen] = useState({ n: 0 });
  useSyncExternalStore(
    useCallback((f) => line?.subscribe(() => (seen.n++, f())) ?? (() => {}), [line]),
    () => seen.n,
  );
}

/** The practice Orak: Orak's own page in a small window of this browser. With a code it is new, without one it goes on. */
export async function practice(code?: string) {
  const { SITE } = await import("../config"), { get, put } = await import("../db");
  const old = await get("tab"), tab = !code && old !== undefined ? await chrome.tabs.get(old).catch(() => null) : null;
  if (tab?.id !== undefined) return void (await chrome.tabs.update(tab.id, { active: true }), await chrome.windows.update(tab.windowId, { focused: true }));
  const w = await chrome.windows.create({ url: `${SITE}/ring?practice${code ? `#${code.split("#")[1]}` : ""}`, type: "popup", width: 400, height: 780, left: 40, top: 60 }), id = w?.tabs?.[0]?.id;
  if (id !== undefined) await put("tab", id);
}
