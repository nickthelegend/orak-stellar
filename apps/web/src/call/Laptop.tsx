// The laptop that asks, beside the phone that reads: one small screen, so that you see two screens disagree before you read either.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address } from "./Address";

export const Laptop = ({ amount, to, address, off }: { amount: string; to: string; address: string; /** the phone read something else: what differs is marked */ off?: boolean }) => (
  <figure className={"laptop" + (off ? " off" : "")}>
    <figcaption>Your laptop</figcaption>
    <div className="laptop-lid">
      <strong>{amount} <small>XLM</small></strong>
      <div className="laptop-to"><b>to {to}</b><Address of={address} /></div>
    </div>
    <i aria-hidden="true" />
  </figure>
);
