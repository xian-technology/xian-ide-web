import { useCallback } from "react";

import { methodArgsKey, readableValue, type MethodArgInputs } from "../lib/contract-args";
import type { ChainContractFile } from "../lib/contract-files";
import { executeContractCall } from "../lib/deployment";
import { failed } from "../lib/outcome";
import { followSent, sendCall, UnconfirmedError, type SendCallResult } from "../lib/wallet";
import type { IdeRpc } from "../lib/xian-client";
import { logSent, type Log } from "./useActivity";
import type { Exclusively } from "./useExclusive";
import { useLatest } from "./useLatest";

export type CallMode = "simulate" | "send";
/** Whether the contract refused, the node could not try, a transaction was not executed, or nobody knows. */
export type CallFailure = "would-fail" | "not-simulated" | "not-executed" | "unanswered";
export type CallState =
  | { status: "running"; mode: CallMode }
  | { status: "simulated"; chi: number; value: string }
  | { status: "sent" | "pending"; txHash?: string }
  | { status: "failed"; reason: CallFailure; message: string };

interface CallEntry {
  state: CallState;
  /** A simulation describes one sender and one immutable set of typed fields. */
  simulation: { account: string | null; fields: MethodArgInputs[string] | undefined } | null;
}

export function shownCall(entry: CallEntry | undefined, account: string | null, fields: MethodArgInputs[string] | undefined) {
  const simulated = entry?.simulation;
  if (simulated && (simulated.account !== account || simulated.fields !== fields)) return undefined;
  return entry?.state;
}

interface Context {
  account: string | null;
  /** The open contract, while its own network is selected. */
  file: ChainContractFile | null;
  rpc: IdeRpc;
  log: Log;
  exclusively: Exclusively;
}

function callFeedback(mode: CallMode, label: string, log: Log, report: (state: CallState) => void) {
  const fail = (error: unknown, reason: CallFailure = mode === "send" ? "not-executed" : "not-simulated") => {
    const { message } = failed(error);
    log("error", `${label}: ${message}`);
    report({ status: "failed", reason: error instanceof UnconfirmedError ? "unanswered" : reason, message });
  };
  const show = (result: SendCallResult) => {
    report({ status: result.status === "pending" ? "pending" : "sent", txHash: result.txHash });
    logSent(log, result, label, "executed");
  };
  return { fail, show };
}

/** The latest simulation or transaction of every function called in this session. */
export function useContractCalls({ account, file, rpc, log, exclusively }: Context) {
  const [calls, attempt] = useLatest<CallEntry>();

  const callFunction = useCallback(async (mode: CallMode, func: string, kwargs: Record<string, unknown>, inputs: MethodArgInputs) => {
    if (!file?.origin) return;
    const { origin } = file;
    const label = `${file.name}.${func}`;
    const key = methodArgsKey(file.id, func);
    const publish = attempt(key);
    const simulation = mode === "simulate" ? { account, fields: inputs[key] } : null;
    const report = (state: CallState) => publish({ state, simulation });
    const { fail, show } = callFeedback(mode, label, log, report);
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
      void followSent(rpc, result, show).catch((error: unknown) => fail(error));
    };

    await exclusively(async () => {
      report({ status: "running", mode });
      log("info", `${mode === "send" ? "Sending" : "Simulating"} ${label}(${readableValue(kwargs, 0)})`);
      await (mode === "send" ? send() : simulate()).catch((error: unknown) => fail(error));
    });
  }, [account, attempt, exclusively, file, log, rpc]);

  return { calls, callFunction };
}
