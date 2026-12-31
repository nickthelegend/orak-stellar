// How long a new Orak has to wait before it takes over, picked before the account opens: it can't be changed later.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { DAY, TRY_WAIT, WAITS, spoken } from "orak-stellar-sdk/browser";
import { chooseWait, shownWait } from "./store";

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
