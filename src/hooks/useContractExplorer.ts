import { useEffect, useState } from "react";

import type { ContractFile } from "../lib/contract-files";
import { sameChainOrigin, type ChainOrigin } from "../lib/network";
import { done, failed, type Outcome } from "../lib/outcome";
import type { IdeRpc } from "../lib/xian-client";

export interface ExplorerData {
  methods: Awaited<ReturnType<IdeRpc["getContractMethods"]>>;
  variables: string[];
  hashes: string[];
}

async function loadExplorer(rpc: IdeRpc, name: string, chainId: string): Promise<ExplorerData> {
  await rpc.requireChainId(chainId);
  const [methods, state] = await Promise.all([rpc.getContractMethods(name), rpc.getContractVars(name)]);
  await rpc.requireChainId(chainId);
  return { methods, ...state };
}

/** The functions and state of the open snapshot, while its own network is selected. */
export function useContractExplorer(activeFile: ContractFile | null, networkOrigin: ChainOrigin | null, rpc: IdeRpc) {
  const file = activeFile?.fromChain && sameChainOrigin(activeFile.origin, networkOrigin) ? activeFile : null;
  const [loaded, setLoaded] = useState<{ file: ContractFile; rpc: IdeRpc; result: Outcome<ExplorerData> } | null>(null);

  useEffect(() => {
    const chainId = file?.origin?.chainId;
    if (!file || !chainId) return;
    let active = true;
    loadExplorer(rpc, file.name, chainId).then(done, failed).then((result) => {
      if (active) setLoaded({ file, rpc, result });
    });
    return () => { active = false; };
  }, [file, rpc]);

  return { file, result: loaded?.file === file && loaded.rpc === rpc ? loaded.result : null };
}
