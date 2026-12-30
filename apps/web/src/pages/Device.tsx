// The Orak up close: turn it in your hand, beside a photo of the real one, and every screen it showed in the testnet runs.
// The real phone in the photo runs another edition's firmware; this page says so. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useState } from "react";
import { Link } from "react-router-dom";
import { Page } from "../components/Shell";
import { Icons } from "../components/kit";
import { SCREENS, shotUrl } from "../data";
import { Phone, pin } from "../orak/phone/Phone";
import { heldShut, heldUp } from "../orak/poses";
import "../orak/orak.css";
import "./device.css";

export default function Device() {
  const [shut, setShut] = useState(false);
  const [on, setOn] = useState(0);
  const shown = SCREENS[on];
  return (
    <Page>
      <section className="held on-bone">
        <div className="wrap held-side">
          <h1>Up close.</h1>
          <figure className="real">
            <img src="/orak/real.jpg" alt="The real Orak in a hand: a frosted flip phone, open, its screen asking for a PIN" width={440} height={740} />
            <figcaption><span className="soft-chip">Real device</span></figcaption>
          </figure>
          <p>Not running Stellar yet. <Link to="/flash">Install on your HW-951</Link></p>
        </div>
        <Phone className="held-orak soft-edge" dev={null} turn picture={shown && shotUrl(shown.file)} describe={shown?.name} shut={shut} open={heldUp} closed={heldShut} ground="#e4e9e3" chip="Render" chipSide="left">
          {!shut && (
            <ul className="parts">
              <li {...pin(41, 78, 0, "top")}><b>Touch screen</b></li>
              <li {...pin(43, -56, 0, "bottom")}><b>12 keys</b></li>
              <li {...pin(41, 112, 0, "top")}><b>USB-C</b></li>
            </ul>
          )}
        </Phone>
        <div className="held-do">
          <button className="btn big" onClick={() => setShut((s) => !s)}>{shut ? "Open it" : "Fold it"}</button>
          <Link to="/try" className="btn primary big has-disc">Use it now <span className="btn-disc">{Icons.arrow}</span></Link>
        </div>
      </section>
      <section className="reel">
        <div className="wrap reel-head"><h2>What it showed.</h2><span className="soft-chip">Recorded on testnet, in software</span></div>
        <div className="reel-strip" role="group" aria-label="Recorded screens" tabIndex={0}>
          {SCREENS.map((s, i) => (
            <button key={s.file} aria-pressed={i === on} title={s.what} onClick={() => { setOn(i); setShut(false); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
              <img src={shotUrl(s.file)} alt={`On the Orak's screen: ${s.what}`} width={320} height={480} loading="lazy" />
              <span>{s.name}</span>
            </button>
          ))}
        </div>
      </section>
    </Page>
  );
}
