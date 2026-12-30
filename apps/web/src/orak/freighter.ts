// Freighter, the browser wallet that holds somebody's old key. It is asked for the address, and for one signature; the page never sees the
// key. Loaded only when somebody presses "Connect Freighter". Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { getNetworkDetails, isConnected, requestAccess, signTransaction } from "@stellar/freighter-api";
import { NotApprovedError, TESTNET, type TxSigner } from "orak-stellar-sdk/browser";

/** Its "the person said no" (SEP-43). Everything else is something that went wrong. */
const NO = -4;
const threw = (e: { code: number; message: string }) => (e.code === NO ? new NotApprovedError("Freighter said no.") : new Error(`Freighter: ${e.message}`));

/** The address it is on. It has to be on Testnet: an address looks the same on every network. */
export async function askFreighter(): Promise<string> {
  if (!(await isConnected()).isConnected) throw new Error("Freighter isn’t in this browser.");
  const { address, error } = await requestAccess();
  if (error) throw threw(error);
  if (!address) throw new NotApprovedError("Freighter gave no address.");
  const net = await getNetworkDetails();
  if (net.error) throw threw(net.error);
  if (net.networkPassphrase !== TESTNET.passphrase) throw new Error("Switch Freighter to Testnet.");
  return address;
}
export const freighterSigner = (address: string): TxSigner => async (tx) => {
  const { signedTxXdr, error } = await signTransaction(tx, { networkPassphrase: TESTNET.passphrase, address });
  if (error) throw threw(error);
  if (!signedTxXdr) throw new NotApprovedError("Freighter gave nothing back.");
  return signedTxXdr;
};
