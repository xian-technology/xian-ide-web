import { useCallback, useRef } from "react";

import { readableValue } from "../lib/contract-args";
import { done, failed, type Outcome } from "../lib/outcome";
import { useActivity } from "./useActivity";
import { useContractCalls } from "./useContractCalls";
import { useContractCheck } from "./useContractCheck";
import { useContractExplorer } from "./useContractExplorer";
import { useContractFiles } from "./useContractFiles";
import { useDeployments } from "./useDeployments";
import { useExclusive } from "./useExclusive";
import { useNetwork } from "./useNetwork";
import { useWallet } from "./useWallet";

/** Everything the IDE knows and can do, composed from one hook per concern. */
export function useIDE() {
  const { activity, log, clearActivity } = useActivity();
  const files = useContractFiles();
  const { account, connect, disconnect } = useWallet();
  const network = useNetwork(log);
  const { rpc, networkUrl, networkOrigin, recordChainId } = network;
  const { openSnapshot } = files;
  const check = useContractCheck(files.activeFile);
  const explorer = useContractExplorer(files.activeFile, networkOrigin, rpc);
  const { busy, exclusively } = useExclusive();
  const deployments = useDeployments({ account, networkOrigin, rpc, log, exclusively });
  const calls = useContractCalls({ account, file: explorer.file, rpc, log, exclusively });
  const loadRequestRef = useRef(0);

  const connectWallet = useCallback(async () => {
    const outcome = await connect();
    if (!outcome.ok) log("error", `Wallet: ${outcome.message}`);
    else if (outcome.value) log("success", `Wallet connected: ${outcome.value}`);
    return outcome;
  }, [connect, log]);

  const loadContract = useCallback(async (name: string): Promise<Outcome> => {
    const requestId = ++loadRequestRef.current;
    const superseded = () => requestId !== loadRequestRef.current;
    try {
      const chainId = await rpc.requireChainId();
      const source = await rpc.getContractSource(name);
      await rpc.requireChainId(chainId);
      if (superseded()) return done(undefined);
      recordChainId(chainId);
      if (!source) throw new Error(`There is no contract named ${name} on ${chainId}.`);
      openSnapshot(name, source, { rpcUrl: networkUrl, chainId });
      log("success", `Opened ${name} from ${chainId}`);
      return done(undefined);
    } catch (error) {
      if (superseded()) return done(undefined);
      const outcome = failed(error);
      log("error", `Could not open ${name}: ${outcome.message}`);
      return outcome;
    }
  }, [log, networkUrl, openSnapshot, recordChainId, rpc]);

  const readState = useCallback(
    (key: string): Promise<Outcome<string>> => rpc.getState(key).then((value) => done(readableValue(value)), failed),
    [rpc],
  );

  /** Read a typed state key into the activity log. */
  const queryState = useCallback(async (key: string) => {
    const outcome = await readState(key);
    if (outcome.ok) log("result", `[${networkUrl}] ${key} = ${outcome.value}`);
    else log("error", `${key}: ${outcome.message}`);
  }, [log, networkUrl, readState]);

  return {
    ...files,
    ...network,
    ...check,
    ...deployments,
    ...calls,
    explorer,
    walletAccount: account,
    connectWallet,
    disconnectWallet: disconnect,
    activity,
    clearActivity,
    loadContract,
    readState,
    queryState,
    busy,
  };
}

export type IDE = ReturnType<typeof useIDE>;
