// The same two slips for an Orak behind the bridge, on USB or in QEMU: what it is asked goes to Approvals, where its screen is.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useLayoutEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Pending, type Status } from "../api";
import { AllowForm, AllowSet, type AllowDraft } from "../components/AllowSlip";
import { m } from "../components/motion";
import { remember, usePayLink } from "../components/pay-link";
import { Slip } from "../components/Slip";
import { ALICE_ADDRESS as ALICE } from "../data";
import type { AccountInfo, Live } from "../live";
import { RISE, type OnCall } from "./Ask";
import { RENDER } from "../table/Table";
import { useTall } from "../table/useTall";

type Signer = NonNullable<Status["signer"]>;
const friends = ALICE ? [{ name: "Alice", address: ALICE }] : [];

/** Asks the Orak through the bridge, then shows it there. */
function useAsk(signer: Signer, onCall: OnCall) {
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), nav = useNavigate(), [seen, room] = useTall();
  useLayoutEffect(() => onCall({ at: "still", chip: signer.kind === "qemu" ? signer.label : RENDER, room: [118, room] }), [signer.kind, signer.label, room]);
  const ask = async (path: string, body: object, then?: () => void) => {
    setErr(null);
    setBusy(true);
    try {
      await api<Pending>(path, { method: "POST", body: JSON.stringify(body) });
      then?.();
      nav("/app/approvals");
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return { err, busy, ask, seen, says: busy ? "Asking the Orak" : "Ask the Orak" };
}

export function CableSend({ signer, onCall }: { signer: Signer; onCall: OnCall }) {
  const [to, setTo] = useState(""), [amount, setAmount] = useState(""), link = usePayLink(), asked = link.asked;
  const { err, busy, ask, seen, says } = useAsk(signer, onCall);
  useEffect(() => {
    if (asked) setTo(asked.to), setAmount(asked.req.amount ?? "");
  }, [asked]);
  return (
    <m.div ref={seen} className="desk-slip" {...RISE}>
      <Slip
        to={to}
        amount={amount}
        onTo={(t) => (link.error && link.clear(), setTo(t))}
        onAmount={setAmount}
        friend={friends[0]}
        asked={asked}
        onLink={link.open}
        onForget={() => (link.clear(), setTo(""), setAmount(""))}
        onSubmit={() => void ask("/api/send", { to, amount, asset: asked?.asset, label: asked?.shop?.domain }, () => asked && void remember(asked))}
        busy={busy}
        ready={!link.reading}
        label={link.reading ? "Reading the link" : says}
        error={link.error ?? err}
      />
    </m.div>
  );
}

export function CableAllow({ signer, acc, onCall }: { signer: Signer; acc: Live<AccountInfo>; onCall: OnCall }) {
  const [draft, setDraft] = useState<AllowDraft>({ to: ALICE ?? "", each: "5", day: "12", asset: "XLM", key: "" });
  const { err, busy, ask, seen, says } = useAsk(signer, onCall), info = acc.state === "ok" ? acc.data : null;
  return (
    <m.div ref={seen} className="desk-slip" {...RISE}>
      {info?.agent ? <AllowSet info={info} friends={friends} busy={busy} onOff={() => void ask("/api/allowance", { off: true })} error={err} />
      : <AllowForm draft={draft} set={(p) => setDraft((d) => ({ ...d, ...p }))} friends={friends} busy={busy} ready={!!info} label={says} error={err ?? (acc.state === "error" ? acc.error : null)} onSubmit={() => void ask("/api/allowance", { ...draft, label: draft.to === ALICE ? "Alice" : undefined })} />}
    </m.div>
  );
}
