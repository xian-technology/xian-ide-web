import { useCallback, useEffect, useMemo, useState } from "react";

import { DEFAULT_RPC, normalizeRpcUrl } from "../lib/network";
import { IdeRpc } from "../lib/xian-client";

const STORAGE_KEY = "xian-ide-network-url";

function loadNetworkUrl(): string {
  try {
    return normalizeRpcUrl(localStorage.getItem(STORAGE_KEY) ?? "") || DEFAULT_RPC;
  } catch {
    return DEFAULT_RPC;
  }
}

export function useNetwork(log: (type: "success" | "error", message: string) => void) {
  const [network, setNetwork] = useState<{ url: string; revision: number; chainId: string | null }>(() => ({
    url: loadNetworkUrl(),
    revision: 0,
    chainId: null,
  }));
  const { url: networkUrl, revision, chainId } = network;
  const rpc = useMemo(() => new IdeRpc(networkUrl), [networkUrl]);
  const networkOrigin = chainId === null ? null : { rpcUrl: networkUrl, chainId };

  const changeNetwork = useCallback((url: string) => {
    setNetwork((current) => ({ url: normalizeRpcUrl(url), revision: current.revision + 1, chainId: null }));
  }, []);

  const recordChainId = useCallback((observedChainId: string) => {
    setNetwork((current) => current.revision === revision && current.chainId !== observedChainId
      ? { ...current, chainId: observedChainId }
      : current);
  }, [revision]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, networkUrl);
    } catch { /* storage may be blocked */ }
  }, [networkUrl]);

  useEffect(() => {
    let active = true;
    void rpc.requireChainId().then((observedChainId) => {
      if (!active) return;
      setNetwork((current) => current.revision === revision && current.chainId === null
        ? { ...current, chainId: observedChainId }
        : current);
      if (revision !== 0) log("success", `Connected to ${networkUrl}`);
    }).catch(() => {
      if (!active) return;
      if (revision !== 0) log("error", `Cannot reach ${networkUrl}`);
    });
    return () => {
      active = false;
    };
  }, [revision, networkUrl, log, rpc]);

  return { rpc, networkUrl, networkOrigin, networkOnline: networkOrigin !== null, changeNetwork, recordChainId };
}
