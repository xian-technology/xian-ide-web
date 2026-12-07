import { useCallback, useEffect, useMemo, useState } from "react";

import { DEFAULT_RPC } from "../lib/network";
import { IdeRpc } from "../lib/xian-client";

const STORAGE_KEY = "xian-ide-network-url";

function loadNetworkUrl(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) || DEFAULT_RPC;
  } catch {
    return DEFAULT_RPC;
  }
}

export function useNetwork(log: (type: "success" | "error", message: string) => void) {
  const [network, setNetwork] = useState(() => ({ url: loadNetworkUrl(), reportResult: false }));
  const [onlineNetwork, setOnlineNetwork] = useState<typeof network | null>(null);
  const { url: networkUrl } = network;
  const rpc = useMemo(() => new IdeRpc(networkUrl), [networkUrl]);

  const changeNetwork = useCallback((url: string) => {
    setNetwork({ url, reportResult: true });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, networkUrl);
    } catch { /* storage may be blocked */ }
  }, [networkUrl]);

  useEffect(() => {
    let active = true;
    const { url, reportResult } = network;
    void rpc.checkConnection().then((online) => {
      if (!active) return;
      setOnlineNetwork(online ? network : null);
      if (reportResult) {
        log(online ? "success" : "error", online ? `Connected to ${url}` : `Cannot reach ${url}`);
      }
    });
    return () => {
      active = false;
    };
  }, [network, log, rpc]);

  return { rpc, networkUrl, networkOnline: onlineNetwork === network, changeNetwork };
}
