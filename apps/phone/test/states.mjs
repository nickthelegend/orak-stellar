// Every screen of the app as the phone would tell the page to draw it. The keys and the addresses are made up; nothing here signs.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
export const NOW = { room: { top: 32, bottom: 24 }, text: 1, lock: true, line: "", until: Date.now() + 52 * 60_000, end: "", picked: false, busy: false, fault: "", gone: false, made: "", wants: false, notices: true, onlyOpen: false, quiet: true, version: "0.1.0" };
const TO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H", FROM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const keys = { address: TO, mark: "#8f03c1aa", held: "secure" }, on = { keys, line: "here" };
const send = { id: "r1", does: "send", title: "Send 10 XLM", amount: "10", asset: "XLM", to: TO, memo: "", get: "", get_asset: "", day: "", agent: "", detail: "", from: FROM, network: "Testnet", ledger: "6300000", calls_itself: "", mismatch: false };
const open = { ...on, picked: true };
export const STATES = {
  start: {},
  "no-lock": { lock: false, press: "Make my keys" },
  gone: { gone: true },
  scan: { keys },
  made: { keys, made: "Keys made." },
  soon: { ...on, line: "none" },
  on, mute: { ...on, notices: false },
  offline: { ...on, line: "offline" }, away: { ...on, line: "away" }, over: { keys, line: "over" }, taken: { keys, line: "taken" },
  link: { keys, wants: true },
  rings: { ...on, ask: { id: "r1" } },
  send: { ...open, ask: send },
  "send-long": { ...open, ask: { ...send, amount: "922337203685.4775807", name: "Grandmother’s corner shop", memo: "18446744073709551615" } },
  "send-site": { ...open, ask: { ...send, amount: "0.0000001", calls_itself: "orak-stellar.vercel.app" } },
  swap: { ...open, ask: { ...send, does: "swap", title: "Swap 250 XLM", amount: "250", to: "", get: "24.8113402", get_asset: "USDC" } },
  allow: { ...open, ask: { ...send, does: "allow", title: "Let an agent pay", amount: "2", day: "10", agent: "#1f22ab90" } },
  setting: { ...open, ask: { ...send, does: "setting", title: "Lock the account for 24 hours", amount: "", asset: "", to: "", detail: "Nothing can be paid until then." } },
  friends: { ...open, ask: { ...send, does: "friends", title: "Any 3 of 5 friends", amount: "", asset: "", to: "", detail: "together can replace this Orak. Each one can lock the account.", friends: [TO, FROM, TO, FROM, TO].join(" ") } },
  help: { ...open, ask: { ...send, does: "help", title: "Bring a friend's account back", amount: "", asset: "", to: "", from: TO, detail: "New Orak ABCD-EFGH-IJKL. Ask your friend for this code.", code: "ABCD-EFGH-IJKL", account: FROM } },
  "help-lock": { ...open, ask: { ...send, does: "help", title: "Lock a friend's account", amount: "", asset: "", to: "", from: TO, detail: "Its passkey and its agent stop. Only its own Orak unlocks it.", code: "", account: FROM } },
  lie: { ...open, ask: { ...send, mismatch: true, why: "The laptop says 1 XLM. The bytes say 10 XLM.", claimed: TO } },
  waiting: { ...open, ask: send, busy: true },
  signed: { ...open, ask: send, end: "signed" }, rejected: { ...open, ask: send, end: "rejected" },
  refused: { ...on, ask: { id: "r2", refused: "it calls harvest", contract: FROM }, end: "refused" },
  mainnet: { ...on, ask: { id: "r3", refused: "Mainnet: this app is for the testnet" }, end: "refused" },
  "not-signed": { ...open, ask: send, fault: "The phone didn’t open your keys." },
  more: { ...on, press: "[aria-label='About this Orak']" },
  "more-key": { ...on, press: ["[aria-label='About this Orak']", "Its key"] },
  "more-rings": { ...on, notices: false, press: ["[aria-label='About this Orak']", "When it rings"] },
  "more-is": { ...on, press: ["[aria-label='About this Orak']", "What it is"] },
  "more-erase": { ...on, press: ["[aria-label='About this Orak']", "Erase it"] },
};
