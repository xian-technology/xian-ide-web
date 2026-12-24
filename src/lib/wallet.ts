import {
  assertSendCallSucceeded,
  connectWallet,
  disconnectWallet,
  getAccounts,
  getInjectedWallet,
  getWalletInfo,
  isWalletAvailable,
  onAccountsChanged,
  onChainChanged,
  onInjectedWalletInitialized,
  signMessage,
  type SendCallResult,
  type WalletInfo
} from "@xian-tech/web-kit";
import type { WalletSendCallRequest } from "./deployment";

export {
  disconnectWallet as disconnect,
  getAccounts,
  getWalletInfo,
  isWalletAvailable,
  onAccountsChanged,
  onChainChanged,
  onInjectedWalletInitialized as onWalletArrived,
  signMessage
};
export type { SendCallResult, WalletInfo };

const REFUSALS: readonly [RegExp, string][] = [
  [/user rejected the request/, "You declined this in your wallet."],
  [/approval dismissed/, "The wallet window was closed before you answered."],
  [/wallet is locked/, "Your wallet is locked. Unlock it and try again."],
  [/already pending/, "Your wallet is still waiting for an answer. Look for its open window."],
  [/changed after this request was reviewed/, "The account or network in your wallet changed in the meantime. Try again."],
  [/cannot cover the chi_supplied fee/, "The account has too little XIAN to pay the transaction fee."],
];

/** Why the wallet did not do it, in plain words where the wallet speaks in its own. */
export function walletFailure(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(REFUSALS.find(([pattern]) => pattern.test(message))?.[1] ?? message);
}

export async function connect(): Promise<string[]> {
  return connectWallet().catch((error: unknown) => { throw walletFailure(error); });
}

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
  // The wallet itself compares the networks only after the approval.
  const walletChain = await wallet.getChainId().catch(() => intent.chainId);
  if (walletChain !== intent.chainId) {
    throw new Error(`Your wallet is on ${walletChain}. Switch it to ${intent.chainId} and try again.`);
  }
  try {
    const result = await wallet.sendCall(
      chi === undefined ? intent : { ...intent, chiSupplied: chi },
      { mode: "checktx", waitForTx: true }
    ) as SendCallResult;
    if (result.status !== "pending" || !result.txHash) assertSendCallSucceeded(result);
    return result;
  } catch (error) {
    throw walletFailure(error);
  }
}

interface Receipts {
  getReceipt(txHash: string): Promise<SendCallResult["receipt"] | null>;
}

/**
 * Show a sent transaction, and show it again once it is confirmed if the
 * wallet stopped waiting before that. Throws if its execution failed.
 */
export async function followSent(rpc: Receipts, sent: SendCallResult, show: (result: SendCallResult) => void): Promise<void> {
  show(sent);
  if (sent.status !== "pending" || !sent.txHash) return;
  const receipt = await rpc.getReceipt(sent.txHash);
  if (!receipt) return;
  const confirmed: SendCallResult = { ...sent, status: "committed", finalized: true, receipt };
  assertSendCallSucceeded(confirmed);
  show(confirmed);
}
