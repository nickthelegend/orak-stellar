// Every screen the Orak showed during the testnet runs: the firmware's own frame buffer, captured from Espressif QEMU.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Page, Reveal } from "../components/Shell";
import { DeviceScreen } from "../components/kit";
import { RUNS, shotUrl } from "../data";
import "./landing.css";

export default function Device() {
  const shots = RUNS.flatMap((r) => r.steps.flatMap((s) => (s.screenshots ?? []).map((p) => ({ p, what: s.what, run: r.title }))));
  return (
    <Page>
      <section className="page-head">
        <div className="wrap page-head-grid">
          <Reveal className="sec-head">
            <h1 className="h-page">Every screen, as it ran.</h1>
            <p className="lede">
              Frame-buffer captures of the Orak Stellar firmware running in Espressif QEMU during the testnet runs: not renders and
              not the board. The board (HW-951, 320 × 480) is BLOCKED until it is plugged in.
            </p>
          </Reveal>
          <figure className="page-head-art">
            <img src="/art/device.webp" alt="A 3D render of the Orak, front three-quarter" width={473} height={800} />
            <figcaption><span className="fig-tag">FIG. 0</span> 3D render, not the board</figcaption>
          </figure>
        </div>
      </section>
      <section style={{ paddingTop: 24 }}>
        <div className="wrap">
          {shots.length === 0 ? (
            <div className="state center"><img src="/art/empty.webp" alt="" width={120} height={120} /><h3>No screens recorded yet</h3><p className="muted">Run <code>pnpm demo</code>.</p></div>
          ) : (
            <div className="shots">
              {shots.map((s, i) => (
                <Reveal key={s.p} delay={(i % 4) * 60}>
                  <DeviceScreen src={shotUrl(s.p)} alt={`Orak screen: ${s.what}`} fig={`FIG. ${String(i + 1).padStart(2, "0")}`} caption={`${s.run}: ${s.what}`} />
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>
    </Page>
  );
}
