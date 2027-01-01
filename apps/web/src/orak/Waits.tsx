// How long a new Orak has to wait before it takes over, picked before the account opens: it can't be changed later.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { DAY, TRY_WAIT, WAITS, spoken } from "orak-stellar-sdk/browser";
import { chooseFalcon, chooseWait, shownWait, takesFalcon, useOrak } from "./store";

/** `first`: the one that is picked until somebody picks another. A minute where people try it, a day where the account is to keep. */
export function Waits({ first }: { first: number }) {
  const [wait, setWait] = useState(() => shownWait(first));
  useEffect(() => chooseWait(wait, first), [wait, first]);
  return (
    <div className="how-long" role="radiogroup" aria-labelledby="how-long-h">
      <span id="how-long-h">Time to stop a new Orak</span>
      {(first === TRY_WAIT ? WAITS : [...WAITS.filter((w) => w >= DAY), TRY_WAIT]).map((w) => (
        <button key={w} type="button" role="radio" aria-checked={w === wait} onClick={() => setWait(w)}>{spoken(w).join(" ")}{w < DAY && <small>to try</small>}</button>
      ))}
    </div>
  );
}

/** Which quantum-safe signatures the account will take, picked before it opens too. Only where the Orak on screen knows Falcon-512. */
export function Signs() {
  const o = useOrak(), [both, setBoth] = useState(takesFalcon), pick = (on: boolean) => (setBoth(on), chooseFalcon(on));
  if (!o.device?.link.hello?.falcon) return null;
  return (
    <div className="how-long" role="radiogroup" aria-labelledby="signs-h">
      <span id="signs-h">Quantum-safe signature</span>
      <button type="button" role="radio" aria-checked={!both} onClick={() => pick(false)}>ML-DSA-65</button>
      <button type="button" role="radio" aria-checked={both} onClick={() => pick(true)}>Falcon-512 too<small>to try</small></button>
    </div>
  );
}
