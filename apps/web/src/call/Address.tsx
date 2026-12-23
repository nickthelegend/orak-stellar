// An address in the four lines the Orak shows it in, letter under letter, so the two can be read against each other. In the text
// face, not Nova Mono: its N looks like no N on the phone. Copyright (c) 2026 Nivesh Gajengi. MIT License.
export const Address = ({ of }: { of: string }) => (
  <code className="lines14">
    <span className="sr">{of}</span>
    {of.match(/.{1,14}/g)?.map((line, i) => <span key={i} aria-hidden="true">{[...line].map((c, k) => <i key={k}>{c}</i>)}</span>)}
  </code>
);
