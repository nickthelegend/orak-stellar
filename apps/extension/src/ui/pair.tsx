// Getting an Orak: a code, a phone that scans it (or the practice one in a window), its keys, its account. The extension sees public keys only.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState, type ReactNode } from "react";
import { DAY, WAITS, spoken } from "orak-stellar-sdk/browser";
import { isAccount, notIts, openAccount, readable, type Step } from "../account";
import { forget, get, put, type Orak } from "../db";
import { Far, asOrak } from "../far";
import { Phone, Qr, practice, useFar } from "./parts";

type Doing = { t: "keys" } | { t: "opening"; at: Step } | { t: "paste"; busy?: boolean };
/** `wanted`: only this Orak will do, because an account is in use. `done`: it is on, and everything about it is kept. */
export function Pair({ wanted, done, who }: { wanted?: Orak; done: (far: Far, orak: Orak) => void; who?: ReactNode }) {
  const [far, setFar] = useState<Far | null>(null), [err, setErr] = useState<string>(), [doing, setDoing] = useState<Doing | null>(null), [kind, setKind] = useState<Orak["kind"]>("phone"), [id, setId] = useState(""), [wait, setWait] = useState(DAY), [turn, setTurn] = useState(0);
  useFar(far);
  useEffect(() => {
    let on = true, mine: Far | undefined;
    setFar(null), setDoing(null);
    Far.start().then((f) => (on ? setFar((mine = f)) : f.stop()), (e) => on && setErr((e as Error).message));
    return () => {
      on = false;
      if (mine && !given.has(mine)) mine.stop();
    };
  }, [turn]);
  const again = () => (setErr(undefined), setKind("phone"), setTurn((n) => n + 1));

  const settle = async (account: string) => {
    const orak = asOrak(far!.keys!, kind, account), was = await get("orak");
    if (was && (was.address !== orak.address || was.account !== account)) await forget(); // other sites were allowed to see another account
    await put("accounts", { ...(await get("accounts")), [orak.address]: account });
    await put("orak", orak);
    given.add(far!);
    done(far!, orak);
  };
  const on = far?.at === "on", keys = on ? far.keys : null;
  // an account that is known is found again without a question
  useEffect(() => {
    if (!keys) return;
    const o = asOrak(keys, kind);
    if (wanted) return void (wanted.address === o.address && wanted.account ? settle(wanted.account) : setErr("That’s another Orak."));
    void (async () => {
      const known = (await get("accounts"))?.[o.address];
      if (known) return settle(known);
      for (const a of (await get("offered")) ?? []) if ((await notIts(a, o).catch(() => "")) === null) return settle(a);
    })();
  }, [keys]);

  const attempt = (f: () => Promise<void>) => (setErr(undefined), void f().catch((e) => (setErr(readable(e)), setDoing(null))));
  const open = () => attempt(async () => {
    setDoing({ t: "opening", at: 0 });
    await settle(await openAccount(asOrak(keys!, kind), wait, (at) => setDoing({ t: "opening", at })));
  });
  const make = () => attempt(async () => (setDoing({ t: "keys" }), await far!.makeKeys(), setDoing(null)));
  const paste = () => attempt(async () => {
    setDoing({ t: "paste", busy: true });
    const a = id.trim(), no = isAccount(a) ? await notIts(a, asOrak(keys!, kind)) : "An account starts with C.";
    if (no) return setErr(no), setDoing({ t: "paste" });
    await settle(a);
  });

  const over = far?.at === "over" || far?.at === "moved", its = kind === "practice";
  const [at, title, body]: [string, ReactNode, ReactNode?] =
    err && (!far || over || wanted) ? ["err", err.replace(/ Try again\.$/, ""), <button type="button" className="btn main" onClick={again}>Try again</button>]
    : !far || far.at === "finding" ? ["wait", "One moment."]
    : over ? ["over", "This code is over.", <button type="button" className="btn main" onClick={again}>New code</button>]
    : far.at === "code" ? ["code", <>Scan it with <br />your phone.</>, <button type="button" className="quiet edge" onClick={() => (setKind("practice"), void practice(far.code))}>No phone? Practice.</button>]
    : far.at === "offline" ? ["offline", "Can’t reach the relay."]
    : far.at === "away" ? ["away", its ? "Open the practice Orak." : "Wake your phone.", its && <button type="button" className="btn main" onClick={() => void practice()}>Open it</button>]
    : far.at === "tap" ? ["tap", its ? "Now switch it on." : "Now tap your phone."]
    : far.at === "pin" ? ["pin", "Type your PIN on it."]
    : !keys ? doing ? ["words", <>Write down <br />its 24 words.</>] : ["make", <>It needs <br />its own keys.</>, <button type="button" className="btn main" onClick={make}>Make them on it</button>]
    : doing?.t === "opening" ? ["opening", "Opening your account.", <ol className="steps">{["Test money", "Account", "Its balance"].map((s, i) => <li key={s} className={i < doing.at ? "did" : i === doing.at ? "at" : ""}><i />{s}</li>)}</ol>]
    : doing?.t === "paste" ? ["paste", <>Which account <br />is yours?</>, <><input className="field" autoFocus placeholder="C…" aria-label="Your account’s address" spellCheck={false} value={id} onChange={(e) => (setId(e.target.value), setErr(undefined))} onKeyDown={(e) => e.key === "Enter" && paste()} /><button type="button" className="btn main" disabled={!id.trim() || doing.busy} onClick={paste}>Use it</button></>]
    : ["open", <>It’s connected.</>, <><div className="waits" role="radiogroup" aria-labelledby="waits-h"><span id="waits-h">Time to stop a new Orak</span>{[...WAITS].sort((a, b) => Number(a < DAY) - Number(b < DAY)).map((w) => <button key={w} type="button" role="radio" aria-checked={w === wait} onClick={() => setWait(w)}>{spoken(w).join(" ")}{w < DAY && <small>to try</small>}</button>)}</div><div className="do"><button type="button" className="btn main" onClick={open}>Open its account</button><button type="button" className="quiet" onClick={() => setDoing({ t: "paste" })}>I have one</button></div></>];
  return (
    <>
      {at !== "code" && <Phone at={["tap", "words", "make"].includes(at) ? "rings" : at === "err" ? "bad" : "shut"} />}
      <div className="words pair rise" key={at} data-at={at} role="status">
        {who}
        {at === "code" && <Qr of={far!.code!} />}
        <h1>{title}</h1>
        {body}
        {err && at !== "err" && <p className="bad" role="alert">{err}</p>}
      </div>
    </>
  );
}
/** Lines that were handed on: whoever has one ends it. */
const given = new WeakSet<Far>();
