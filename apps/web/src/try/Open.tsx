// First your keys: the Orak on the table makes them, and shows its 24 words. Then an account opens for it on testnet, paid by the
// faucet. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { LOCAL } from "../api";
import { Ask, type OnCall } from "../app/Ask";
import { feeXlm, Icons } from "../components/kit";
import { drawn } from "../orak/device";
import { PIN_SCREENS } from "../orak/engine";
import { useScreen } from "../orak/phone/Phone";
import { OnChain } from "../orak/Stage";
import { TRY_WAIT } from "orak-stellar-sdk/browser";
import { Signs, Waits } from "../orak/Waits";
import { askPhone, boot, makeKeys, open, startOver, useOrak, type OpenStep } from "../orak/store";
import { EDGE, LAPTOP, useAct } from "./parts";

const STEPS: [OpenStep, string][] = [["payer", "Test money for the fees"], ["deploy", "The account, on chain"], ["fund", "10,000 test XLM in it"]];

export default function Open({ onCall }: { onCall: OnCall }) {
  const o = useOrak(), op = o.opening, screen = useScreen(o.device), soft = drawn(o.device);
  const [err, act] = useAct(), phone = o.usb.phone && o.real || o.device?.kind === "phone";
  // its own way in for somebody who has 24 words: # on an Orak without keys, here or on this computer
  const empty = screen === "no_keys";
  useEffect(() => {
    if (!soft || !empty) return;
    const go = (e: KeyboardEvent) => void (e.key === "#" && !e.repeat && soft.key("#", true));
    const up = (e: KeyboardEvent) => void (e.key === "#" && soft.key("#", false));
    addEventListener("keydown", go);
    addEventListener("keyup", up);
    return () => (removeEventListener("keydown", go), removeEventListener("keyup", up));
  }, [soft, empty]);
  const own =
    screen === "words" ? { says: "24 new backup words", name: "Your keys", what: phone ? "are made, on your phone" : "are made, on the Orak", todo: "Test keys: no need to write them.", hold: phone ? "Hold" : undefined }
    : screen === "entry" && o.device?.keys ? { says: "Three of your 24 words, before a PIN", name: "Your PIN", what: "can erase these keys", todo: "Type three of your words.", typed: "Test words only. Never type a real wallet’s words into a website." }
    : screen === "entry" ? { says: "Type your 24 words on its keys", name: "Your keys", what: "from words you have", todo: LOCAL ? "Type your 24 words." : "Your test words.", typed: "Test words only. Never type a real wallet’s words into a website." }
    : screen === "restore" ? { says: "Use these keys", name: "Your keys", what: "from words you have", todo: "Use these keys?", hold: "Hold to use them" }
    : null;
  const words = LOCAL && empty && <button type="button" className={"btn big " + (o.account ? "primary" : "on-deck")} onClick={() => (soft?.key("#", true), soft?.key("#", false))}>I have my 24 words</button>;
  const now = op ? STEPS.findIndex(([k]) => k === op.step) : 0, stuck = op?.error;
  return (
    <Ask
      onCall={onCall}
      front={o.device}
      own={own}
      edge={EDGE}
      sum={[null, null]}
      end={{ landed: "", go: null }}
      slip={() =>
        o.account && !o.device?.keys ? (
          <div className="desk-type">
            <h1>No keys on it.</h1>
            <p>{LOCAL ? "Your 24 words bring them back." : "They were test keys."}</p>
            <div className="desk-go">{words}<button type="button" className={"btn big " + (LOCAL ? "on-deck" : "primary")} onClick={() => act(startOver)}>Start over</button></div>
            {err && <p className="note-err" role="alert">{err}</p>}
          </div>
        ) : phone && !o.device?.keys && !op && !o.usb.error ? (
          <div className="desk-type"><h1>First, <br />your keys.</h1><p role="status">{o.device?.away ? "Wake your phone." : "Look at your phone."}</p></div>
        ) : o.device?.keys || op ? (
          <div className="desk-type">
            <h1>{stuck ? <>Not open yet.</> : <>Opening your <br />account.</>}</h1>
            <ol className="opens" aria-live="polite">
              {STEPS.map(([s, says], i) => {
                const done = op?.step === "done" || i < now, tx = op?.txs[s];
                return <li key={s} className={done ? "done" : i === now && op ? "now" : ""}><i>{done && Icons.check}</i>{says}{tx && (done || stuck) && <OnChain tx={tx} />}</li>;
              })}
            </ol>
            {stuck && <p className="note-err" role="alert">{stuck}</p>}
            {o.toppingUp && <p role="status">Getting more test XLM.</p>}
            {(stuck || !op) && <div className="desk-go"><button type="button" className="btn primary big" onClick={() => act(open)}>{stuck ? "Try again" : "Open my account"}</button></div>}
          </div>
        ) : (
          <div className="desk-type">
            <h1>First, <br />your keys.</h1>
            {!!o.openCost && <p>Free: test money pays the {feeXlm(o.openCost)} XLM fee.</p>}
            <Waits first={TRY_WAIT} />
            <Signs />
            <div className="desk-go">
              {o.bootError ? <button type="button" className="btn primary big" onClick={() => act(boot)}>Try again</button>
              : <button type="button" className="btn primary big" disabled={!o.device || !!o.tooDear || o.openCost === undefined} onClick={() => act(makeKeys)}>Make my keys</button>}
              {words}
              {LAPTOP && !phone && <button type="button" className="btn on-deck big" disabled={!!o.tooDear} onClick={() => act(askPhone)}>Use your phone</button>}
            </div>
            {(err ?? o.bootError ?? o.tooDear ?? o.usb.error) && <p className="note-err" role="alert">{err ?? o.bootError ?? o.tooDear ?? o.usb.error}</p>}
          </div>
        )
      }
    />
  );
}

/** The Orak has its PIN on the screen: nothing else can be done here meanwhile. */
export function Pin({ onCall }: { onCall: OnCall }) {
  const o = useOrak(), screen = useScreen(o.device), wiped = screen === "wiped";
  if (!PIN_SCREENS.includes(screen)) return null;
  return (
    <Ask
      onCall={onCall}
      front={o.device}
      own={{ says: wiped ? "Its keys are erased" : "Type your PIN on its keys", name: wiped ? "Keys erased." : "Your PIN.", what: null, todo: wiped ? (LOCAL ? "Your 24 words bring them back." : "They were test keys.") : screen === "pin" ? "Type it on the phone." : screen === "pin_power" ? "It went off. Read the phone." : "Choose on the phone.", typed: "Your number keys work too." }}
      edge={EDGE}
      sum={[null, null]}
      end={{ landed: "", go: null }}
      slip={() => null}
    />
  );
}
