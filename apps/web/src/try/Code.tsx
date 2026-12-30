// Use your phone: a code on paper, your phone's camera, and from then on that phone is the Orak. The code goes once a phone is there.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import qrcode from "qrcode-generator";
import { useEffect, useLayoutEffect, useMemo } from "react";
import type { OnCall } from "../app/Ask";
import { RISE } from "../app/Ask";
import { AnimatePresence, m } from "../components/motion";
import { hangUp, useOrak } from "../orak/store";
import { RENDER, YOURS } from "../table/Table";
import { useTall } from "../table/useTall";
import { EDGE } from "./parts";

/** Dark squares on the paper's own colour, four of them free around. */
function Qr({ of }: { of: string }) {
  const [n, path] = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(of);
    q.make();
    const n = q.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return [n, d];
  }, [of]);
  return <svg className="qr" viewBox={`-4 -4 ${n + 8} ${n + 8}`} role="img" aria-label="A code for your phone’s camera" shapeRendering="crispEdges"><path d={path} fill="#0e1512" /></svg>;
}

export default function Code({ onCall }: { onCall: OnCall }) {
  const o = useOrak(), [tall, room] = useTall(EDGE[1]), code = o.pairing?.code, at = code ? "code" : o.usb.state === "pin" ? "pin" : o.pairing && !o.usb.away ? "tap" : "wait";
  useLayoutEffect(() => onCall({ at: "still", chip: code ? RENDER : YOURS, room: [EDGE[0], room] }), [room, !code]); // no phone has it yet
  useEffect(() => () => onCall({ at: "still" }), []);
  return (
    <AnimatePresence mode="wait" initial={false}>
      {code ? (
        <m.div key="code" ref={tall} className="desk-slip" {...RISE}>
          <div className="slip code">
            <Qr of={code} />
            <h1>Scan it with <br />your phone.</h1>
          </div>
          <button type="button" className="quiet" onClick={() => hangUp()}>Not now</button>
        </m.div>
      ) : (
        <m.div key={at} ref={tall} className="desk-type" {...RISE} aria-live="polite">
          <h1>{at === "tap" ? <>Now tap <br />your phone.</> : at === "pin" ? <>Type your PIN <br />on it.</> : <>Wake your <br />phone.</>}</h1>
          <button type="button" className="quiet" onClick={() => hangUp()}>Not now</button>
        </m.div>
      )}
    </AnimatePresence>
  );
}
