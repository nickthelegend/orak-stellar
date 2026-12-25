// When nobody can open an account (testnet's storage costs more than the faucet can give, or testnet doesn't answer),
// /try shows an account that exists: the shared demo vault, its balance read live, and what it really did, with the
// Orak's own recorded screens. Nothing here signs: the vault's keys are not in this page or in the repository.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icons } from "../components/kit";
import { RUNS, ended, fmtXlm, shotUrl, stepName } from "../data";
import { readAccount, useLive } from "../live";
import { Lid } from "../table/Lid";
import { open, priceOpening, priceSwap, type State } from "./store";

type View = "send" | "attack" | "rotate";
/** Which recorded steps each tab shows, as [run, step]. The swap was made on a test account of its own, not on the vault. */
const SHOWN: Record<View, { chip: string; title: string; steps: [string, number][] }> = {
  send: { chip: "Shared demo vault", title: "Recorded payments.", steps: [["2-address-swap", 1], ["3-daily-limit", 2], ["7-sep7-merchant", 0]] },
  attack: { chip: "Shared demo vault", title: "Recorded attacks.", steps: [["2-address-swap", 0], ["1-hacked-laptop", 0], ["1-hacked-laptop", 1]] },
  rotate: { chip: "Recorded test account", title: "A recorded swap.", steps: [["5-restore-rotate", 4], ["5-restore-rotate", 7], ["5-restore-rotate", 8], ["5-restore-rotate", 9]] },
};
const END = { landed: "Landed", refused: "Refused", never: "Not signed" } as const;

/** Opening an account can't work right now, and nothing is under way. */
export const blocked = (o: State) => !o.account && !o.bootError && !o.feeAsk && (!!o.opening?.error || (!o.opening && (!!o.tooDear || o.openCost === null)));

/** This browser has an account, but its payer can't pay for a key swap: show the recorded one. One under way, or made, stays. */
export const noSwap = (o: State) => !!o.swapDear && !!o.info && !o.info.rotation && o.otherIs !== "old" && !o.feeAsk && !(o.run && ["asking", "review", "signed", "sent"].includes(o.run.phase));

export function useShared(view: View) {
  const [at, pick] = useState(0);
  useEffect(() => pick(0), [view]);
  const items = SHOWN[view].steps.flatMap(([id, i]) => {
    const run = RUNS.find((r) => r.id === id), step = run?.steps[i];
    return run && step ? [{ name: stepName(run, i), end: ended(step), what: step.what, tx: step.tx, file: step.screenshots?.[0], account: run.account }] : [];
  });
  const item = items[at] ?? items[0];
  return { ...SHOWN[view], items, item, pick, account: item?.account, picture: item?.file && shotUrl(item.file) };
}

type Shared = ReturnType<typeof useShared>;

/** Whose account this is and what it holds, read from testnet now; why yours can't be opened, and the way to try again. */
export function SharedHead({ o, x }: { o: State; x: Shared }) {
  const [acc] = useLive(readAccount, x.account, 30000);
  const [asking, setAsking] = useState(false);
  const again = () => {
    setAsking(true);
    void (o.account ? priceSwap() : o.opening?.error ? open() : priceOpening()).finally(() => setAsking(false));
  };
  const sent = o.opening?.error && o.opening.step !== "done" ? o.opening.txs[o.opening.step] : undefined;
  return (
    <div className="desk-type recorded">
      <span className="soft-chip">{x.chip}</span>
      <h1>{x.title}</h1>
      <p className="holds">
        {acc.state !== "error" && <strong>{acc.state === "ok" ? fmtXlm(Math.floor(acc.data.balanceXlm)) : "…"} <small>XLM</small></strong>}
        <a className="on-chain" href={`https://stellar.expert/explorer/testnet/contract/${x.account}`} target="_blank" rel="noreferrer" title={x.account}>On chain {Icons.ext}</a>
      </p>
      <div className="desk-go">
        <Link to="/app" className="btn primary big has-disc">{o.account ? "Your account" : "See the vault"} <span className="btn-disc">{Icons.arrow}</span></Link>
        <button type="button" className="btn on-deck big" disabled={asking} onClick={again}>{asking ? "Checking" : o.account ? "Check again" : "Try opening mine"}</button>
      </div>
      <p className="why" role="status">{o.swapDear ?? o.opening?.error ?? o.tooDear ?? "Testnet didn’t answer."}{sent && <> <a className="on-chain" href={sent.explorer} target="_blank" rel="noreferrer" title={sent.hash}>On chain {Icons.ext}</a></>}</p>
    </div>
  );
}

/** What it did, each with the Orak's own recorded screen. */
export function SharedList({ x }: { x: Shared }) {
  return (
    <section className="recorded-list" id="did">
      <div className="wrap">
        <ul>
          {x.items.map((it, i) => (
            <li key={it.name} className={it === x.item ? "on" : ""}>
              <button type="button" aria-pressed={it === x.item} onClick={() => x.pick(i)} title={it.what}>
                <i className={it.end === "landed" ? "ok" : "bad"} aria-hidden="true">{it.end === "landed" ? Icons.check : Icons.cross}</i>
                <b>{it.name}</b>
                <span>{END[it.end]}</span>
              </button>
              {it.tx ? <a className="on-chain" href={it.tx.explorer} target="_blank" rel="noreferrer" title={it.tx.hash} aria-label={`${it.name}, on chain`}>{Icons.ext}</a> : <span />}
            </li>
          ))}
        </ul>
        <Lid picture={x.picture} lamp={!x.picture ? "off" : x.item?.end === "landed" ? "ask" : "bad"} says={x.item?.what} chip={x.picture ? "Recorded" : "Not asked"} />
      </div>
    </section>
  );
}
