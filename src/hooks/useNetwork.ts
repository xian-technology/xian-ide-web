import { useCallback, useEffect, useMemo, useState } from "react";

import { DEFAULT_RPC, normalizeRpcUrl, type ChainOrigin } from "../lib/network";
import type { NetworkStatus } from "../lib/next-step";
import { setWalletNetwork } from "../lib/wallet";
import { IdeRpc } from "../lib/xian-client";
import { useStoredState } from "./useStoredState";

const RETRY_MS = 3000;

/** The network somebody chose. Null follows the site's own, also when that changes. */
function chosenUrl(stored: unknown): string | null {
  const url = typeof stored === "string" ? normalizeRpcUrl(stored) : "";
  return url === DEFAULT_RPC ? null : url || null;
}

/** What the current connection attempt found; an older attempt's answer is ignored. */
interface Probe { attempt: number; chainId: string | null }

/** Look for a node again while there is none: a local one is often started, or restarted, while the page is open. */
function useRetry(offline: boolean, rpc: IdeRpc, onFound: (chainId: string) => void) {
  useEffect(() => {
    if (!offline) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;
    const retryLater = () => {
      if (active) timer = setTimeout(() => void rpc.requireChainId().then(onFound, retryLater), RETRY_MS);
    };
    retryLater();
    return () => { active = false; clearTimeout(timer); };
  }, [offline, onFound, rpc]);
}

export function useNetwork(log: (type: "success" | "error", message: string) => void) {
  const [chosen, setChosen] = useStoredState("xian-ide-chosen-network", chosenUrl);
  const networkUrl = chosen ?? DEFAULT_RPC;
  const [attempt, setAttempt] = useState(0);
  const [probe, setProbe] = useState<Probe | null>(null);
  const rpc = useMemo(() => new IdeRpc(networkUrl), [networkUrl]);

  const settled = probe?.attempt === attempt ? probe : null;
  const chainId = settled?.chainId ?? null;
  const networkOrigin = useMemo<ChainOrigin | null>(
    () => (chainId === null ? null : { rpcUrl: networkUrl, chainId }),
    [chainId, networkUrl],
  );
  const networkStatus: NetworkStatus = settled === null ? "connecting" : chainId === null ? "offline" : "online";

  /** Select an endpoint, or try the current one again. */
  const changeNetwork = useCallback((url: string) => {
    setChosen(chosenUrl(url));
    setAttempt((current) => current + 1);
  }, [setChosen]);

  const recordChainId = useCallback((observed: string) => {
    setProbe((current) => (current && current.attempt > attempt ? current : { attempt, chainId: observed }));
  }, [attempt]);

  useEffect(() => {
    let active = true;
    rpc.requireChainId().then((observed) => {
      if (!active) return;
      setProbe({ attempt, chainId: observed });
      log("success", `Connected to ${observed} at ${networkUrl}`);
    }, () => {
      if (!active) return;
      setProbe({ attempt, chainId: null });
      log("error", `Cannot reach ${networkUrl}`);
    });
    return () => { active = false; };
  }, [attempt, networkUrl, log, rpc]);

  useEffect(() => setWalletNetwork(rpc.forWallet), [rpc]);

  useRetry(networkStatus === "offline", rpc, recordChainId);

  return { rpc, networkUrl, networkOrigin, networkStatus, changeNetwork, recordChainId };
}
