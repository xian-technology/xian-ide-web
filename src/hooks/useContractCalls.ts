import { useCallback, useState } from "react";

import { displayValue, methodArgsKey, readableValue } from "../lib/contract-args";
import type { ChainContractFile } from "../lib/contract-files";
import { executeContractCall } from "../lib/deployment";
import { failed } from "../lib/outcome";
import { sendCall } from "../lib/wallet";
import type { IdeRpc } from "../lib/xian-client";
import type { Log } from "./useActivity";
import type { Exclusively } from "./useExclusive";

export type CallMode = "simulate" | "send";
/** Whether the contract refused, the node could not try, or a transaction was not executed. */
export type CallFailure = "would-fail" | "not-simulated" | "not-executed";
export type CallState =
  | { status: "running"; mode: CallMode }
  | { status: "simulated"; chi: number; value: string }
  | { status: "sent" | "pending"; txHash?: string }
  | { status: "failed"; reason: CallFailure; message: string };

interface Context {
  account: string | null;
  /** The open contract, while its own network is selected. */
  file: ChainContractFile | null;
  rpc: IdeRpc;
  log: Log;
  exclusively: Exclusively;
}

/** The latest simulation or transaction of every function called in this session. */
export function useContractCalls({ account, file, rpc, log, exclusively }: Context) {
  const [calls, setCalls] = useState<Record<string, CallState>>({});

  const callFunction = useCallback(async (mode: CallMode, func: string, kwargs: Record<string, unknown>) => {
    const origin = file?.origin;
    if (!file || !origin) return;
    const label = `${file.name}.${func}`;
    const report = (state: CallState) =>
      setCalls((current) => ({ ...current, [methodArgsKey(file.id, func)]: state }));
    const fail = (error: unknown, reason: CallFailure = mode === "send" ? "not-executed" : "not-simulated") => {
      const { message } = failed(error);
      log("error", `${label}: ${message}`);
      report({ status: "failed", reason, message });
    };
    if (!account) return fail("Connect a wallet first.");

    const simulate = async () => {
      await rpc.requireChainId(origin.chainId);
      const result = await rpc.simulate({ sender: account, contract: file.name, function: func, kwargs });
      await rpc.requireChainId(origin.chainId);
      if (!result.success) return fail(result.error ?? "The simulation failed.", "would-fail");
      const value = readableValue(result.result);
      report({ status: "simulated", chi: result.chiUsed, value });
      log("success", `${label} simulated, ${result.chiUsed} chi`);
      log("result", value);
    };
    const send = async () => {
      const result = await executeContractCall({
        rpc, expectedChainId: origin.chainId, sender: account, contract: file.name, function: func, kwargs, sendCall,
      });
      const pending = result.status === "pending";
      report({ status: pending ? "pending" : "sent", txHash: result.txHash });
      log(pending ? "info" : "success", `${label} ${pending ? "is awaiting confirmation" : "executed"}`);
      log("result", displayValue(result, 2));
    };

    await exclusively(async () => {
      report({ status: "running", mode });
      log("info", `${mode === "send" ? "Sending" : "Simulating"} ${label}(${displayValue(kwargs)})`);
      await (mode === "send" ? send() : simulate()).catch((error: unknown) => fail(error));
    });
  }, [account, exclusively, file, log, rpc]);

  return { calls, callFunction };
}
