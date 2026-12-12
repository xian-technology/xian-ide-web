import {
  assertSendCallSucceeded,
  connectWallet,
  getAccounts,
  getInjectedWallet,
  getWalletInfo,
  isWalletAvailable,
  onAccountsChanged,
  onChainChanged,
  signMessage,
  type SendCallResult,
  type WalletInfo
} from "@xian-tech/web-kit";
import type { WalletSendCallRequest } from "./deployment";

export {
  connectWallet as connect,
  getAccounts,
  getWalletInfo,
  isWalletAvailable,
  onAccountsChanged,
  onChainChanged,
  signMessage
};
export type { WalletInfo };

/**
 * Submit a contract call through the injected wallet, bound to the IDE's
 * chain and account. Preserve the hash if confirmation is pending, and
 * surface definite rejection or failed execution as errors.
 */
export async function sendCall({ chi, ...intent }: WalletSendCallRequest): Promise<SendCallResult> {
  const wallet = getInjectedWallet();
  if (!wallet) {
    throw new Error("Xian wallet extension not detected. Install it and reload.");
  }
  const result = await wallet.sendCall(
    chi === undefined ? intent : { ...intent, chiSupplied: chi },
    { mode: "checktx", waitForTx: true }
  ) as SendCallResult;
  if (result.status !== "pending" || !result.txHash) assertSendCallSucceeded(result);
  return result;
}
