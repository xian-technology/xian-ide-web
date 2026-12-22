import type { ContractCheck } from "./contract-check";
import { deploymentNameError } from "./contract-names";

export type NetworkStatus = "connecting" | "online" | "offline";

export interface DeployFacts {
  /** The latest compiler result for the draft, or null before the first one. */
  check: ContractCheck | null;
  name: string;
  networkStatus: NetworkStatus;
  walletAccount: string | null;
  /** The name this draft already took on the selected network. */
  deployedName: string | null;
}

export type DeployStep =
  | { kind: "checking" | "fix-name" | "connecting" | "choose-network" | "open" | "connect-wallet" | "deploy" }
  | { kind: "fix-problems"; count: number };

/** The one thing to do next, starting with what needs neither a network nor a wallet. */
export function nextDeployStep({ check, name, networkStatus, walletAccount, deployedName }: DeployFacts): DeployStep {
  if (!check) return { kind: "checking" };
  if (!check.methods) {
    return { kind: "fix-problems", count: check.diagnostics.filter(({ severity }) => severity === "error").length };
  }
  if (deploymentNameError(name)) return { kind: "fix-name" };
  if (networkStatus === "connecting") return { kind: "connecting" };
  if (networkStatus === "offline") return { kind: "choose-network" };
  if (name === deployedName) return { kind: "open" };
  if (!walletAccount) return { kind: "connect-wallet" };
  return { kind: "deploy" };
}
