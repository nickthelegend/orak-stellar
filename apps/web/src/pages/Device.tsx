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
      <section>
        <div className="wrap">
          <Reveal className="sec-head">
            <div>
              <span className="eyebrow">The device</span>
              <h1 className="h-page" style={{ fontSize: "clamp(40px,5vw,64px)" }}>Every screen, as it ran.</h1>
            </div>
            <p className="lede">
              These are frame-buffer captures of the Orak Stellar firmware running in Espressif QEMU during the testnet runs, not
              renders and not the board. The board (HW-951, 320 × 480) is BLOCKED until it is plugged in.
            </p>
          </Reveal>
          {shots.length === 0 ? (
            <div className="state center"><p className="muted">No screens recorded yet. Run <code>pnpm demo</code>.</p></div>
          ) : (
            <div className="shots">
              {shots.map((s, i) => (
                <Reveal key={s.p} delay={(i % 4) * 60}>
                  <DeviceScreen src={shotUrl(s.p)} alt={`Orak screen: ${s.what}`} caption={`${s.run} · ${s.what}`} />
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>
    </Page>
  );
}
