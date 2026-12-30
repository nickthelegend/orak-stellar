// What opens under the extension's icon: what you have, what was asked, who may ask. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { createRoot } from "react-dom/client";
import { Asks, Have, Sites, useHolds, useLanded, useOrak } from "./lists";
import { Head, Icons, Phone } from "./parts";

const whole = () => (void chrome.tabs.create({ url: "home.html" }), window.close());
function Popup() {
  const orak = useOrak(), h = useHolds(orak?.account);
  useLanded();
  if (orak === undefined) return <main className="pop" />;
  if (!orak?.account)
    return (
      <main className="ask pop">
        <Head />
        <Phone />
        <div className="words rise"><h1>Connect <br />your Orak.</h1><div className="do"><button type="button" className="btn main" onClick={whole}>Connect it</button></div></div>
      </main>
    );
  return (
    <main className="pop">
      <Phone />
      <Head practice={orak.kind === "practice"}><button type="button" className="round" aria-label="Open in a tab" onClick={whole}>{Icons.tab}</button></Head>
      <section className="have"><Have orak={orak} h={h} /></section>
      <section className="sheet">
        <h2>Last asks</h2>
        <Asks most={3} onMore={whole} />
        <h2>Sites</h2>
        <Sites most={2} onMore={whole} />
      </section>
    </main>
  );
}
// an ask that got lost behind another window comes back to the front
void chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.TAB] }).then((all) => {
  const ask = all.find((c) => c.documentUrl?.startsWith(chrome.runtime.getURL("ask.html")));
  if (ask) void chrome.windows.update(ask.windowId, { focused: true }).then(() => window.close());
});
createRoot(document.getElementById("root")!).render(<Popup />);
