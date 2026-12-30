// What this site and the extension know, keep and send. Every line is something the code does: apps/extension/src/db.ts has all that the extension
// keeps, its manifest every place it may talk to. Change this page with them. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Page } from "../components/Shell";
import "./privacy.css";

const PARTS: [string, [string, string][]][] = [
  ["The extension keeps", [
    ["Your Orak’s public keys", "On this computer. They can’t spend."],
    ["Your account’s address", "On this computer, with its last balance."],
    ["Sites you allowed", "Until you remove them."],
    ["Your last 30 asks", "Site, amount, receiver, result."],
    ["The link to your phone", "For one hour at most."],
  ]],
  ["It sends", [
    ["To a site you allow", "Your address, and approvals you give."],
    ["To your phone, sealed", "The ask, and the site’s name."],
    ["To Stellar’s test network", "Your address, to read your balance."],
    ["To our relay", "Sealed messages. It can’t open them."],
  ]],
  ["Others can see", [
    ["Our relay", "Your IP address. It writes nothing down."],
    ["Stellar’s test servers", "Your IP address and account address."],
    ["Everybody", "Every payment. The ledger is public."],
    ["Any site", "That you have the extension."],
  ]],
  ["It never", [
    ["Reads your pages", "Sites speak to it, or nothing happens."],
    ["Holds a key that spends", "Those stay on your Orak."],
    ["Tracks you", "No analytics, no ads, nothing sold."],
  ]],
  ["This site", [
    ["Cookies", "None."],
    ["Storage", "A practice Orak keeps its keys here."],
    ["Hosting", "Vercel sees your IP address."],
  ]],
];
export default function Privacy() {
  return (
    <Page cta={false}>
      <article className="wrap privacy">
        <header><h1>Privacy</h1><p>December 30, 2026</p></header>
        {PARTS.map(([h, rows]) => (
          <section key={h}><h2>{h}</h2><dl>{rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></section>
        ))}
        <section>
          <h2>Delete it</h2>
          <p>Remove the extension. Chrome deletes all it kept.</p>
          <p>Questions: <a href="https://github.com/nickthelegend/orak-stellar/issues" target="_blank" rel="noreferrer">open an issue on GitHub</a>.</p>
        </section>
      </article>
    </Page>
  );
}
