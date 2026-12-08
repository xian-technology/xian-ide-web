import { chiToSupply } from "@xian-tech/client";

export interface WalletSendCallRequest {
  chainId: string;
  expectedSender: string;
  contract: string;
  function: string;
  kwargs: Record<string, unknown>;
  chi?: number;
}

export type WalletSendCall = (payload: WalletSendCallRequest) => Promise<unknown>;

export interface DeployContractSourceOptions {
  /** Chain the IDE reads from; the wallet refuses to sign for another chain. */
  chainId: string;
  expectedSender: string;
  name: string;
  source: string;
  constructorArgs?: Record<string, unknown>;
  sendCall: WalletSendCall;
}

function hasConstructorArgs(args: Record<string, unknown> | undefined): boolean {
  return args !== undefined && Object.keys(args).length > 0;
}

export async function deployContractSource(
  options: DeployContractSourceOptions
): Promise<unknown> {
  if (typeof options.source !== "string" || options.source.length === 0) {
    throw new Error("contract source must be a non-empty string");
  }

  const kwargs: Record<string, unknown> = {
    name: options.name,
    code: options.source,
  };
  if (hasConstructorArgs(options.constructorArgs)) {
    kwargs.constructor_args = options.constructorArgs;
  }

  return options.sendCall({
    chainId: options.chainId,
    expectedSender: options.expectedSender,
    contract: "submission",
    function: "submit_contract",
    kwargs,
  });
}

export type SimulateCall = (request: {
  sender: string;
  contract: string;
  function: string;
  kwargs: Record<string, unknown>;
}) => Promise<{ success: boolean; chiUsed: number; error?: string }>;

export interface ExecuteContractCallOptions {
  rpc: { requireChainId(expectedChainId?: string): Promise<string>; simulate: SimulateCall };
  expectedChainId?: string;
  sender: string;
  contract: string;
  function: string;
  kwargs: Record<string, unknown>;
  /** Explicit chi budget; without one the call is simulated first. */
  chi?: number;
  sendCall: WalletSendCall;
}

/**
 * Submit a contract call. A failing simulation stops it before the wallet;
 * a passing one supplies its simulated cost plus the SDK's fixed margin
 * (`chiToSupply`), which absorbs a transaction landing in between.
 */
export async function executeContractCall(options: ExecuteContractCallOptions): Promise<unknown> {
  const { rpc } = options;
  const chainId = await rpc.requireChainId(options.expectedChainId);
  let chi = options.chi;
  if (!chi) {
    const simulation = await rpc.simulate({
      sender: options.sender,
      contract: options.contract,
      function: options.function,
      kwargs: options.kwargs,
    });
    if (!simulation.success) {
      throw new Error(`Simulation failed: ${simulation.error || "Unknown error"}`);
    }
    chi = chiToSupply(simulation.chiUsed);
    if (options.expectedChainId !== undefined) await rpc.requireChainId(chainId);
  }
  return options.sendCall({
    chainId,
    expectedSender: options.sender,
    contract: options.contract,
    function: options.function,
    kwargs: options.kwargs,
    chi,
  });
}
