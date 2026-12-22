// A shop's payment link (SEP-0007) on the transfer slip: read, checked against the shop's own key, and priced.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PayRequest } from "orak-stellar-sdk/browser";

const sdk = () => import("orak-stellar-sdk/browser");

export interface Asked {
  req: PayRequest;
  asset: "XLM" | "USDC";
  /** what the payment goes to: the address, with a number memo inside it */
  to: string;
  /** what it takes when the account has no USDC: a swap first, for about this much XLM */
  swap?: number;
  /** a shop that proved the link is its own */
  shop?: { domain: string; met: "new" | "known" | "changed" };
}
const SHOPS = "orak.shops.v1"; // each shop's key, as it was the last time: the standard asks a wallet to notice when it changes
const shops = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(SHOPS) ?? "{}");
  } catch {
    return {};
  }
};
export const isLink = (text: string) => /^\s*web\+stellar:/i.test(text);

/** Everything about the link that can be wrong is said before anything is asked of the Orak. */
export async function readLink(text: string): Promise<Asked> {
  const { USDC, checkOrigin, parsePay, payTo } = await sdk(), req = parsePay(text), { code, issuer } = req.asset;
  const asset = !issuer ? "XLM" : code === USDC.code && issuer === USDC.issuer ? "USDC" : undefined;
  if (!asset) throw new Error(`Orak doesn’t know that ${code}.`);
  const { to, carries } = payTo(req);
  if (!carries) throw new Error("That shop needs a written memo. Orak can only send a number.");
  const o = await checkOrigin(req), was = o && shops()[o.domain];
  return { req, asset, to, shop: o ? { domain: o.domain, met: !was ? "new" : was === o.key ? "known" : "changed" } : undefined };
}
/** The link that was opened, until it is paid or forgotten: the page may swap one slip for the other while it finds out which Orak there is. */
let held = "";

/** Once somebody has paid a shop, its key is the one to expect. */
export async function remember(a: Asked) {
  held = "";
  const o = await (await sdk()).checkOrigin(a.req).catch(() => null);
  if (o) localStorage.setItem(SHOPS, JSON.stringify({ ...shops(), [o.domain]: o.key }));
}

export function usePayLink() {
  const [asked, setAsked] = useState<Asked | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  const open = useCallback(async (text: string) => {
    const n = ++turn.current;
    setError(null);
    setAsked(null);
    setReading(true);
    try {
      const a = await readLink(text);
      if (n === turn.current) setAsked(a);
    } catch (e) {
      if (n === turn.current) setError((e as Error).message);
    } finally {
      if (n === turn.current) setReading(false);
    }
  }, []);
  const clear = useCallback(() => ((held = ""), turn.current++, setAsked(null), setError(null), setReading(false)), []);
  // opened as a link: /app/send#web+stellar:pay?… (after a "#" it never reaches a server)
  useEffect(() => {
    const read = () => {
      const h = location.hash.slice(1), text = isLink(h) ? h : safe(h);
      if (isLink(text)) {
        held = text;
        history.replaceState(history.state, "", location.pathname); // not again on a reload
      }
      if (held) void open(held);
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, [open]);
  return { asked, reading, error, open, clear };
}
const safe = (h: string) => {
  try {
    return decodeURIComponent(h);
  } catch {
    return "";
  }
};
