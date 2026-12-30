// The extension's service worker: Chrome's part of the desk. Pages of the extension open lines through onConnect, web pages through
// onConnectExternal, and Chrome never mixes the two up. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { SITE } from "./config";
import { change, get, put } from "./db";
import { Desk, type SiteLine, type WindowLine } from "./desk";

const WIDE = 400, HIGH = 640;
const desk = new Desk({
  version: chrome.runtime.getManifest().version,
  home: SITE,
  account: async () => (await get("orak"))?.account,
  sites: async () => (await get("sites")) ?? [],
  allow: (origin, account) => change("sites", (was) => [{ origin, account, at: Date.now() }, ...was.filter((s) => s.origin !== origin)]),
  remove: (origin) => change("sites", (was) => was.filter((s) => s.origin !== origin)),
  offered: (accounts) => put("offered", accounts),
  async open(ask, near) {
    const by = near === undefined ? undefined : await chrome.windows.get(near).catch(() => undefined);
    // at the right edge of the window that asks, where Chrome's own popups are
    const at = by?.left !== undefined && by.top !== undefined && by.width ? { left: Math.max(0, by.left + by.width - WIDE - 24), top: Math.max(0, by.top + 72) } : {};
    const make = (more: object) => chrome.windows.create({ url: `ask.html#${ask.id}`, type: "popup", width: WIDE, height: HIGH, focused: true, ...more });
    const w = await make(at).catch(() => make({})); // a place that is off every screen is refused
    return () => void (w?.id !== undefined && chrome.windows.remove(w.id).catch(() => {}));
  },
  count: (n) => void (chrome.action.setBadgeText({ text: n ? String(n) : "" }), chrome.action.setBadgeBackgroundColor({ color: "#a4532a" })),
});

chrome.runtime.onConnectExternal.addListener((port) => desk.site(port as unknown as SiteLine));
chrome.runtime.onConnect.addListener((port) => {
  // the extension's own window, and no other page of it
  if (port.sender?.id !== chrome.runtime.id || !port.sender.url?.startsWith(chrome.runtime.getURL("ask.html"))) return port.disconnect();
  desk.window(port as unknown as WindowLine);
});
chrome.runtime.onInstalled.addListener(({ reason }) => reason === "install" && void chrome.tabs.create({ url: "home.html" }));
