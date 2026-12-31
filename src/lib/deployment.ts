import { chiToSupply } from "@xian-tech/client";
import {
  buildKwargs, readContractMethods, stringifyJson, type ContractMethod, type FieldValues,
} from "@xian-tech/types/contract-arguments";
import { compileContractArtifacts } from "./compiler";

/** What was typed for a draft's constructor, and what is wrong with it. */
export interface ConstructorForm { values: FieldValues; errors: Record<string, string> }
export const EMPTY_FORM: ConstructorForm = { values: {}, errors: {} };

export function deploymentConstructor(name: string, source: string): ContractMethod | null {
  const { vm_ir_json } = compileContractArtifacts(name, source);
  if (!vm_ir_json) throw new Error("Compiler returned no contract IR");
  return readContractMethods(vm_ir_json).constructor;
}

export function deploymentArguments(method: ContractMethod, values: FieldValues):
  | { ok: true; args: Record<string, unknown> }
  | { ok: false; errors: Record<string, string> } {
  const result = buildKwargs(method, values);
  if (!result.ok) return result;
  return { ok: true, args: JSON.parse(stringifyJson(result.kwargs)) as Record<string, unknown> };
}

export interface WalletSendCallRequest {
  chainId: string;
  expectedSender: string;
  contract: string;
  function: string;
  kwargs: Record<string, unknown>;
  chi?: number;
}

export type WalletSendCall<Result = unknown> = (payload: WalletSendCallRequest) => Promise<Result>;

export interface DeployContractSourceOptions<Result> {
  /** Chain the IDE reads from; the wallet refuses to sign for another chain. */
  chainId: string;
  expectedSender: string;
  name: string;
  source: string;
  constructorArgs?: Record<string, unknown>;
  sendCall: WalletSendCall<Result>;
}

function hasConstructorArgs(args: Record<string, unknown> | undefined): boolean {
  return args !== undefined && Object.keys(args).length > 0;
}

export async function deployContractSource<Result>(options: DeployContractSourceOptions<Result>): Promise<Result> {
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

export interface ExecuteContractCallOptions<Result> {
  rpc: { requireChainId(expectedChainId?: string): Promise<string>; simulate: SimulateCall };
  expectedChainId?: string;
  sender: string;
  contract: string;
  function: string;
  kwargs: Record<string, unknown>;
  /** Explicit chi budget; without one the call is simulated first. */
  chi?: number;
  sendCall: WalletSendCall<Result>;
}

/**
 * Submit a contract call. A failing simulation stops it before the wallet;
 * a passing one supplies its simulated cost plus the SDK's fixed margin
 * (`chiToSupply`), which absorbs a transaction landing in between.
 */
export async function executeContractCall<Result>(options: ExecuteContractCallOptions<Result>): Promise<Result> {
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
    chi = chiToSupply(simulation.chiUsed, undefined, options);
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
