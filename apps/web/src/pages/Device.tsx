// Every screen the Orak showed during the testnet runs: the firmware's own frame buffer, captured from Espressif QEMU.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Link } from "react-router-dom";
import { Page, Reveal } from "../components/Shell";
import { DeviceScreen, Icons } from "../components/kit";
import { RUNS, shotUrl } from "../data";
import "./landing.css";

export default function Device() {
  const runs = RUNS.map((r) => ({ r, shots: r.steps.flatMap((s) => (s.screenshots ?? []).map((p) => ({ p, what: s.what }))) })).filter((x) => x.shots.length);
  return (
    <Page>
      <section className="page-head device-head">
        <div className="wrap page-head-grid">
          <Reveal className="sec-head">
            <h1 className="h-page">Every screen, as it ran.</h1>
            <p className="lede">
              These are the firmware’s own pixels while it signed on testnet: in Espressif QEMU, and in a browser for the last set.
              No board has run it yet. The HW-951 (320 × 480) is BLOCKED until one is plugged in.
            </p>
            <Link to="/try" className="btn primary has-disc" style={{ justifySelf: "start" }}>Use one now, in your browser <span className="btn-disc">{Icons.arrow}</span></Link>
          </Reveal>
          <figure className="page-head-art">
            <img src="/art/device.webp" alt="A 3D render of the Orak, front three-quarter" width={473} height={800} />
          </figure>
        </div>
      </section>
      <section style={{ paddingTop: 24 }}>
        <div className="wrap shot-runs">
          {runs.length === 0 ? (
            <div className="state center"><img src="/art/empty.webp" alt="" width={120} height={120} /><h3>No screens recorded yet</h3><p className="muted">Run <code>pnpm demo</code>.</p></div>
          ) : (
            runs.map(({ r, shots }) => (
              <div key={r.id} className="shot-run">
                <h2>{r.title}</h2>
                <div className="shots">
                  {shots.map((s, i) => (
                    <Reveal key={s.p} delay={(i % 4) * 60}>
                      <DeviceScreen plain src={shotUrl(s.p)} alt={`Orak screen: ${s.what}`} caption={s.what} />
                    </Reveal>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </Page>
  );
}
