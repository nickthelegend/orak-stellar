// The extension's manifest. Every entry that lets it do something has its reason in store/PERMISSIONS.md; test/manifest.test.ts holds the two
// together. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";

const here = (f) => new URL(f, import.meta.url), { version } = JSON.parse(fs.readFileSync(here("package.json"), "utf8"));
export const RELAY = "https://orak-relay.201-18-198-162.sslip.io";
/** Everywhere the extension's own pages may connect to: the relay to the phone, and Stellar's testnet. */
export const TALKS_TO = [RELAY, "https://soroban-testnet.stellar.org", "https://horizon-testnet.stellar.org", "https://friendbot.stellar.org"];

export const manifest = {
  manifest_version: 3,
  name: "Orak for Stellar",
  short_name: "Orak",
  version,
  description: "A site asks, your Orak answers. Approve Stellar testnet payments on your phone, never in the browser.",
  homepage_url: "https://orak-stellar.vercel.app",
  minimum_chrome_version: "116",
  icons: { 16: "icons/16.png", 32: "icons/32.png", 48: "icons/48.png", 128: "icons/128.png" },
  action: { default_popup: "popup.html", default_title: "Orak", default_icon: { 16: "icons/16.png", 32: "icons/32.png" } },
  background: { service_worker: "worker.js", type: "module" },
  // no "permissions": the extension keeps its things in its own IndexedDB, and opens its own windows, which needs none
  host_permissions: [`${RELAY}/*`],
  // which pages may ask it something. It puts nothing into any page, and reads none
  externally_connectable: { matches: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*", "http://*.localhost/*"] },
  content_security_policy: {
    extension_pages: `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self' ${TALKS_TO.join(" ")}; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  },
  incognito: "split",
};
/** The public key that gives the download its ID. The Chrome Web Store has its own, and takes no package with this in it. */
export const KEY = fs.readFileSync(here("key.txt"), "utf8").trim();
