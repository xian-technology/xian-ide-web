import { XianClient, type TransactionReceipt } from "@xian-tech/client";

import { DEFAULT_VM_PROFILE } from "./profile";
import type { WalletNetwork } from "./wallet";

export interface SimulationResult {
  success: boolean;
  chiUsed: number;
  result: unknown;
  error?: string;
}

/** How a node answers a simulation it had no capacity to run. */
const BUSY_NODE = "Simulation capacity exceeded";
/** How long, and how often, to look for a transaction the wallet stopped waiting for. */
const CONFIRMATION = { timeoutMs: 60 * 60_000, pollIntervalMs: 3000 };

/** RPC instance for one IDE network selection, including its in-flight operations. */
export class IdeRpc {
  private readonly client: XianClient;
  /** This network, for a wallet connected through WalletConnect. */
  readonly forWallet: WalletNetwork = {
    getChainId: () => this.requireChainId(),
    waitForTx: (txHash, options) => this.client.waitForTx(txHash, options),
  };

  constructor(rpcUrl: string) {
    this.client = new XianClient({ rpcUrl, vmProfile: DEFAULT_VM_PROFILE });
  }

  async getContractSource(contract: string): Promise<string | null> {
    return this.client.getContractSource(contract);
  }

  async getContractMethods(
    contract: string
  ): Promise<Array<{ name: string; arguments: Array<{ name: string; type: string }> }>> {
    const [ir, methods] = await Promise.all([
      this.client.getContractIr(contract),
      this.client.getContractMethods(contract),
    ]);
    if (ir === null) return [];

    const { functions } = JSON.parse(ir) as { functions: { name: string; visibility: string }[] };
    const exported = new Set(functions.filter((func) => func.visibility === "export").map((func) => func.name));
    return methods.filter((method) => exported.has(method.name));
  }

  async getContractVars(
    contract: string
  ): Promise<{ variables: string[]; hashes: string[] }> {
    return this.client.getContractVars(contract);
  }

  async getState(key: string): Promise<unknown> {
    return this.client.getStateKey(key);
  }

  /** What the call would do. Throws when the node did not run it, which says nothing about the contract. */
  async simulate(payload: {
    sender: string;
    contract: string;
    function: string;
    kwargs: Record<string, unknown>;
  }): Promise<SimulationResult> {
    const decoded = await this.client.simulate(payload);
    const failed = decoded.status !== 0;
    if (failed && String(decoded.result).startsWith(BUSY_NODE)) throw new Error("The node is busy. Try again in a moment.");
    return {
      success: !failed,
      chiUsed: Number(decoded.chi_used ?? 0),
      result: decoded.result ?? null,
      error: failed ? String(decoded.result ?? "Simulation failed") : undefined,
    };
  }

  /** The receipt of a sent transaction, or null if the network still has not confirmed it. */
  async getReceipt(txHash: string): Promise<TransactionReceipt | null> {
    return this.client.waitForTx(txHash, CONFIRMATION).catch(() => null);
  }

  async requireChainId(expectedChainId?: string): Promise<string> {
    const status = await this.client.getStatus();
    const result = status.result;
    const nodeInfo =
      typeof result === "object" && result !== null
        ? (result as { node_info?: unknown }).node_info
        : undefined;
    const network =
      typeof nodeInfo === "object" && nodeInfo !== null
        ? (nodeInfo as { network?: unknown }).network
        : undefined;
    if (typeof network !== "string" || !network.trim()) {
      throw new Error("Selected node did not report a chain id; cannot pin the wallet network.");
    }
    if (expectedChainId !== undefined && network !== expectedChainId) {
      throw new Error(`Selected node reports ${network}. Reopen the contract on this network.`);
    }
    return network;
  }
}
