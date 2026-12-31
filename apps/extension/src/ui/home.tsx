// The extension in a tab: getting an Orak, and after that everything it was asked and every site that may ask.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { forget, keptPass } from "../db";
import { Asks, Have, Sites, useHolds, useLanded, useOrak } from "./lists";
import { Pair } from "./pair";
import { Head, Phone, cabled, practice, useKept } from "./parts";

function Home() {
  const orak = useOrak(), h = useHolds(orak?.account), paired = useKept(async () => !!(await keptPass())), [code, setCode] = useState(false);
  useLanded();
  if (orak === undefined) return <main className="home" />;
  if (!orak?.account) return <main className="home alone"><section className="left"><Head /><Pair done={(far) => far.stop()} /></section></main>;
  const its = orak.kind === "practice";
  return (
    <main className="home">
      <section className="left">
        <Head kind={orak.kind} />
        {code ? <Pair wanted={orak} done={(far) => (far.stop(), setCode(false))} /> : (
          <>
            <Phone />
            <div className="have">
              <Have orak={orak} h={h} />
              <div className="do">
                {cabled(orak.kind) ? <span className="chip">Answers on its cable</span> : paired === false ? <button type="button" className="btn main" onClick={() => setCode(true)}>Find your Orak</button> : its ? <button type="button" className="btn" onClick={() => void practice()}>Show the Orak</button> : <span className="chip">Your phone answers</span>}
                <button type="button" className="quiet" onClick={() => void forget()}>Use another</button>
              </div>
            </div>
          </>
        )}
      </section>
      <section className="right">
        <div className="sheet"><h2>Last asks</h2><Asks /></div>
        <div className="sheet"><h2>Sites</h2><Sites /></div>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Home />);
