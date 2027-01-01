// The two keys of a payment, wherever one is signed: the ring (ed25519, what every Stellar wallet has today) and the lattice
// (ML-DSA-65, FIPS 204, the quantum-safe one). They fill with the firmware's own hold. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { motionValue, useMotionValueEvent } from "motion/react";
import { useState } from "react";
import { m } from "../components/motion";
import type { Device } from "../orak/device";
import { KeyGlyph, NAMES, type KeyLook } from "../orak/Keys";

const KINDS = ["ring", "lattice"] as const, FULL = motionValue(1), NONE = motionValue(0);

/** What the two are, on the first screen: both full, each with its name. */
const GOOD: [KeyLook, KeyLook] = [{ fill: FULL, state: "ok", says: "" }, { fill: FULL, state: "ok", says: "" }];
export function BothKeys() {
  return (
    <div className="kp named">
      {KINDS.map((k, i) => (
        <figure key={k}>
          <KeyGlyph kind={k} look={GOOD[i]} />
          <figcaption><b>{NAMES[k].is}</b><span>{k === "ring" ? "Today’s key" : "Quantum-safe, FIPS 204"}</span></figcaption>
        </figure>
      ))}
    </div>
  );
}

export function Pair({ looks, big }: { looks: [KeyLook, KeyLook]; big?: boolean }) {
  return (
    <div className={"kp" + (big ? " big" : "")}>
      {KINDS.map((k, i) => {
        const says = looks[i].says || (looks[i].state === "ok" ? "Signed" : "");
        return (
          <figure key={k} className={looks[i].state}>
            <KeyGlyph kind={k} look={looks[i]} />
            <figcaption><b>{big ? NAMES[k].says : looks[i].is ?? NAMES[k].is}</b><span>{big ? `${looks[i].is ?? NAMES[k].is}${says && `: ${says.toLowerCase()}`}` : says}</span></figcaption>
          </figure>
        );
      })}
    </div>
  );
}

/** A quantum computer has worked out the old key from the public one: that key is full and genuine. The other one is missing,
 *  unless you hold and make it for the thief. */
export function Thief({ dev, signed }: { dev: Device | null; signed: boolean }) {
  const [held, setHeld] = useState(false);
  useMotionValueEvent(dev?.hold ?? NONE, "change", (v) => setHeld(v > 0.01));
  const second: KeyLook = signed ? { fill: FULL, state: "ok", says: "from you" } : held ? { fill: dev!.hold, state: "sign", says: "from you" } : { fill: NONE, state: "bad", says: "Missing" };
  return (
    <m.div className="stolen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>
      <p>A quantum computer <span className="soft-chip">Played by a script</span></p>
      <Pair big looks={[{ fill: FULL, state: "ok", says: "Genuine" }, second]} />
    </m.div>
  );
}
