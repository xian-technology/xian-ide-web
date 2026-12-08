import { XianClient } from "@xian-tech/client";

import { DEFAULT_VM_PROFILE } from "./profile";

export interface SimulationResult {
  success: boolean;
  chiUsed: number;
  result: unknown;
  error?: string;
  stateChanges?: Record<string, unknown>;
}

/** RPC instance for one IDE network selection, including its in-flight operations. */
export class IdeRpc {
  private readonly client: XianClient;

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

  async simulate(payload: {
    sender: string;
    contract: string;
    function: string;
    kwargs: Record<string, unknown>;
  }): Promise<SimulationResult> {
    try {
      const decoded = await this.client.simulate(payload);
      const rawStateChanges = decoded.state_changes ?? decoded.state;
      const stateChanges =
        rawStateChanges !== null && typeof rawStateChanges === "object" && !Array.isArray(rawStateChanges)
          ? rawStateChanges as Record<string, unknown>
          : undefined;
      return {
        success: decoded.status === 0,
        chiUsed: Number(decoded.chi_used ?? 0),
        result: decoded.result ?? null,
        error: decoded.status !== 0 ? String(decoded.result ?? "Simulation failed") : undefined,
        stateChanges,
      };
    } catch (error) {
      return {
        success: false,
        chiUsed: 0,
        result: null,
        error: error instanceof Error ? error.message : String(error)
      };
    }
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
