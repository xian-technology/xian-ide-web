import { useCallback } from "react";
import type { FieldValues } from "@xian-tech/types/contract-arguments";

import { compilerErrorMessage } from "../lib/compiler";
import type { ContractFile } from "../lib/contract-files";
import { contractStem, deploymentName } from "../lib/contract-names";
import { deployContractSource, deploymentArguments, deploymentConstructor } from "../lib/deployment";
import type { ChainOrigin } from "../lib/network";
import { followSent, sendCall, UnconfirmedError, type SendCallResult } from "../lib/wallet";
import type { IdeRpc } from "../lib/xian-client";
import { logSent, type Log } from "./useActivity";
import type { Exclusively } from "./useExclusive";
import { useLatest } from "./useLatest";

export type DeployState =
  | { status: "running"; name: string }
  | { status: "deployed" | "pending"; name: string; txHash?: string; origin: ChainOrigin }
  | { status: "failed"; name: string; message: string; unanswered: boolean };

interface Context {
  account: string | null;
  networkOrigin: ChainOrigin | null;
  rpc: IdeRpc;
  log: Log;
  exclusively: Exclusively;
}

/** Deployments of this session, by draft. */
export function useDeployments({ account, networkOrigin, rpc, log, exclusively }: Context) {
  const [deployments, attempt] = useLatest<DeployState>();

  /** Deploy a draft. Returns the arguments to correct, or null once it was handed over. */
  const deploy = useCallback((file: ContractFile, values: FieldValues): Record<string, string> | null => {
    const name = deploymentName(file);
    const report = attempt(file.id);
    const fail = (error: unknown) => {
      const message = compilerErrorMessage(error);
      const unanswered = error instanceof UnconfirmedError;
      log("error", `${unanswered ? "No answer about" : "Could not deploy"} ${name}: ${message}`);
      report({ status: "failed", name, message, unanswered });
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

    const show = (result: SendCallResult) => {
      report({ status: result.status === "pending" ? "pending" : "deployed", name, txHash: result.txHash, origin: networkOrigin });
      logSent(log, result, name, "deployed");
    };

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
        void followSent(rpc, result, show).catch(fail);
      } catch (error) {
        fail(error);
      }
    });
    return null;
  }, [account, attempt, exclusively, log, networkOrigin, rpc]);

  return { deployments, deploy };
}
