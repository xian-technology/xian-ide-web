import {
  assertSendCallSucceeded,
  ConnectionClosedError,
  connectWallet,
  disconnectWallet,
  enableWalletConnect,
  getAccounts,
  getInjectedWallet,
  getWalletInfo,
  isWalletAvailable,
  onAccountsChanged,
  onChainChanged,
  onInjectedWalletInitialized,
  signMessage,
  type SendCallResult,
  type WalletConnectOptions,
  type WalletInfo
} from "@xian-tech/web-kit";
import type { WalletSendCallRequest } from "./deployment";

export {
  ConnectionClosedError,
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

export const WALLET_URL = "https://docs.xian.technology/tools/xian-wallet-browser";

export type WalletNetwork = ReturnType<WalletConnectOptions["network"]>;

let network: WalletNetwork | null = null;

/** The network the IDE shows. A wallet connected through WalletConnect is connected for this one. */
export function setWalletNetwork(shown: WalletNetwork): void {
  network = shown;
}

/** Let people connect the wallet on their phone, next to the browser extension. */
export function offerWalletConnect(projectId: string): void {
  enableWalletConnect({
    projectId,
    name: "Xian IDE",
    description: "Write, check and deploy Xian smart contracts",
    network: () => {
      if (!network) throw new Error("No network selected");
      return network;
    },
    walletUrl: WALLET_URL
  });
}

const REFUSALS: readonly [RegExp, string][] = [
  [/user rejected the request/, "You declined this in your wallet."],
  [/approval dismissed/, "The wallet window was closed before you answered."],
  [/wallet is locked/, "Your wallet is locked. Unlock it and try again."],
  [/already pending/, "Your wallet is still waiting for an answer. Look for its open window."],
  [/changed after this request was reviewed/, "The account or network in your wallet changed in the meantime. Try again."],
  [/cannot cover the chi_supplied fee/, "The account has too little XIAN to pay the transaction fee."],
];

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Provider codes a wallet answers with before it signs anything. */
const REFUSAL_CODES: readonly unknown[] = [4001, 4100, 4200, 4901];
/** The same without a code, which WalletConnect does not carry over from a phone. */
const REFUSED_BEFORE_SIGNING = /^(this transaction would fail|walletconnect cannot carry this call|wallet account does not match)/i;

/** The wallet gave no clear answer, so the transaction may be on its way. */
export class UnansweredError extends Error {
  constructor(reason: string) {
    super(`The transaction may have been sent. Check before you send it again. The wallet reported: ${reason}`);
  }
}

function sendingFailure(error: unknown): Error {
  const reason = messageOf(error);
  const refused = REFUSAL_CODES.includes(Object(error).code)
    || REFUSED_BEFORE_SIGNING.test(reason)
    || REFUSALS.some(([pattern]) => pattern.test(reason));
  return refused ? walletFailure(error) : new UnansweredError(reason);
}

/** Why the wallet did not do it, in plain words where the wallet speaks in its own. */
export function walletFailure(error: unknown): Error {
  const message = messageOf(error);
  return new Error(REFUSALS.find(([pattern]) => pattern.test(message))?.[1] ?? message);
}

export async function connect(): Promise<string[]> {
  return connectWallet().catch((error: unknown) => {
    throw error instanceof ConnectionClosedError ? error : walletFailure(error);
  });
}

/**
 * Submit a contract call through the connected wallet, bound to the IDE's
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
    throw new Error(`Your wallet is on ${walletChain}. Switch it to ${intent.chainId}, or disconnect and connect it again.`);
  }
  const result = await wallet.sendCall(
    chi === undefined ? intent : { ...intent, chiSupplied: chi },
    { mode: "checktx", waitForTx: true }
  ).catch((error: unknown) => { throw sendingFailure(error); }) as SendCallResult;
  try {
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
