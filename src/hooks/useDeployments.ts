import { useCallback, useState } from "react";
import type { FieldValues } from "@xian-tech/types/contract-arguments";

import { compilerErrorMessage } from "../lib/compiler";
import { displayValue } from "../lib/contract-args";
import type { ContractFile } from "../lib/contract-files";
import { contractStem, deploymentName } from "../lib/contract-names";
import { deployContractSource, deploymentArguments, deploymentConstructor } from "../lib/deployment";
import type { ChainOrigin } from "../lib/network";
import { sendCall } from "../lib/wallet";
import type { IdeRpc } from "../lib/xian-client";
import type { Log } from "./useActivity";
import type { Exclusively } from "./useExclusive";

export type DeployState =
  | { status: "running"; name: string }
  | { status: "deployed" | "pending"; name: string; txHash?: string; origin: ChainOrigin }
  | { status: "failed"; name: string; message: string };

interface Context {
  account: string | null;
  networkOrigin: ChainOrigin | null;
  rpc: IdeRpc;
  log: Log;
  exclusively: Exclusively;
}

/** Deployments of this session, by draft. */
export function useDeployments({ account, networkOrigin, rpc, log, exclusively }: Context) {
  const [deployments, setDeployments] = useState<Record<string, DeployState>>({});

  /** Deploy a draft. Returns the arguments to correct, or null once it was handed over. */
  const deploy = useCallback((file: ContractFile, values: FieldValues): Record<string, string> | null => {
    const name = deploymentName(file);
    const report = (state: DeployState) => setDeployments((current) => ({ ...current, [file.id]: state }));
    const fail = (error: unknown) => {
      const message = compilerErrorMessage(error);
      log("error", `Could not deploy ${name}: ${message}`);
      report({ status: "failed", name, message });
    };
    if (!account || !networkOrigin) {
      fail(new Error(account ? "Connect to a network first." : "Connect a wallet first."));
      return null;
    }

    let constructorArgs: Record<string, unknown> | undefined;
    try {
      const constructor = deploymentConstructor(contractStem(file.name) || "contract", file.code);
      if (constructor) {
        const built = deploymentArguments(constructor, values);
        if (!built.ok) return built.errors;
        constructorArgs = built.args;
      }
    } catch (error) {
      fail(error);
      return null;
    }

    void exclusively(async () => {
      report({ status: "running", name });
      log("info", `Deploying ${name} to ${networkOrigin.chainId}`);
      try {
        const result = await deployContractSource({
          chainId: await rpc.requireChainId(networkOrigin.chainId),
          expectedSender: account,
          name,
          source: file.code,
          constructorArgs,
          sendCall,
        });
        const status = result.status === "pending" ? "pending" : "deployed";
        report({ status, name, txHash: result.txHash, origin: networkOrigin });
        log(status === "pending" ? "info" : "success", `${name} ${status === "pending" ? "is awaiting confirmation" : "deployed"}`);
        log("result", displayValue(result, 2));
      } catch (error) {
        fail(error);
      }
    });
    return null;
  }, [account, exclusively, log, networkOrigin, rpc]);

  return { deployments, deploy };
}
