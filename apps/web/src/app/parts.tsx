// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Icons } from "../components/kit";

/** The link to a transaction: its hash is in the title, not on the screen. */
export const OnChain = ({ href, hash, small }: { href: string; hash: string; small?: boolean }) => <a className={"on-chain" + (small ? " small" : "")} href={href} target="_blank" rel="noreferrer" title={hash} aria-label={small ? "On chain" : undefined}>{!small && "On chain "}{Icons.ext}</a>;
