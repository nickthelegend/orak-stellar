// In the bar, the place of an Orak outside this page: on, locked, or gone with the way back. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { askPhone, boot, connect, useOrak } from "../orak/store";

export default function Seat() {
  const { usb, device } = useOrak();
  useEffect(() => void boot(), []);
  if (usb.phone) {
    const is = usb.state === "on" && !usb.away ? "On your phone" : usb.state === "pin" ? "Type your PIN on it" : usb.state === "gone" ? "Phone gone" : usb.away ? "Phone asleep" : "Looking";
    return (
      <>
        <span className={"signer " + (usb.state === "gone" || usb.away ? "bad" : "soft")} title={device?.keys?.address ?? usb.error}><i />{is}</span>
        {(usb.state === "gone" || usb.away) && <Link to="/try" className="btn sm" onClick={() => void askPhone()}>Scan again</Link>}
      </>
    );
  }
  if (usb.state === "on") return <span className={"signer " + (usb.emulated ? "soft" : "on")} title={device?.keys?.address}><i />{usb.emulated ? "QEMU Orak" : "Orak on USB"}</span>;
  if (usb.state === "pin" || usb.state === "empty") return <Link to="/start" className="signer soft"><i />{usb.state === "pin" ? "Type your PIN on it" : "No keys yet"}</Link>;
  return (
    <>
      <span className="signer bad" title={usb.error}><i />{usb.state === "opening" ? "Looking" : "Unplugged"}</span>
      <button type="button" className="btn sm" disabled={usb.state === "opening"} onClick={() => void connect()}>Connect</button>
    </>
  );
}
