// A shop's code, read by this computer's camera. Every frame stays in the page. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { Icons } from "./kit";
import { isLink } from "./pay-link";

/** Shops' links then open here. The browser asks the person; phones have no such setting. */
const openHere = () => navigator.registerProtocolHandler("web+stellar", `${location.origin}/app/send#%s`);

export default function Scan({ onLink, onClose }: { onLink: (text: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null);
  const [says, setSays] = useState("Show it the code.");
  const done = useRef(onLink);
  done.current = onLink;
  useEffect(() => {
    let stream: MediaStream | undefined, timer = 0, over = false;
    const paper = document.createElement("canvas"), pen = paper.getContext("2d", { willReadFrequently: true })!;
    const look = () => {
      const v = video.current;
      if (over || !v) return;
      if (v.videoWidth) {
        const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        paper.width = v.videoWidth * k;
        paper.height = v.videoHeight * k;
        pen.drawImage(v, 0, 0, paper.width, paper.height);
        const seen = jsQR(pen.getImageData(0, 0, paper.width, paper.height).data, paper.width, paper.height)?.data;
        if (seen && isLink(seen)) return done.current(seen);
        if (seen) setSays("That code isn’t a payment.");
      }
      timer = window.setTimeout(look, 120);
    };
    box.current?.showModal();
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
        if (over) return stream.getTracks().forEach((t) => t.stop());
        video.current!.srcObject = stream;
        await video.current!.play();
        look();
      } catch (e) {
        if (!over) setSays((e as Error).name === "NotAllowedError" ? "The camera is blocked. Paste the link." : "No camera here. Paste the link.");
      }
    })();
    return () => {
      over = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <dialog ref={box} className="scan" onClose={onClose} aria-label="Scan a payment code">
      <div className="scan-view"><video ref={video} muted playsInline /><i aria-hidden="true" /></div>
      <p role="status">{says}</p>
      {"registerProtocolHandler" in navigator && <button type="button" className="scan-keep" onClick={openHere}>Open pay links in Orak</button>}
      <button type="button" className="scan-x" onClick={onClose} aria-label="Close">{Icons.cross}</button>
    </dialog>
  );
}
