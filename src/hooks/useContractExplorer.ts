import { useEffect, useState } from "react";

import type { ContractFile } from "../lib/contract-files";
import { sameChainOrigin, type ChainOrigin } from "../lib/network";
import type { IdeRpc } from "../lib/xian-client";

type ExplorerData = {
  methods: Awaited<ReturnType<IdeRpc["getContractMethods"]>>;
  variables: string[];
};

async function loadExplorer(rpc: IdeRpc, name: string, chainId: string): Promise<ExplorerData> {
  await rpc.requireChainId(chainId);
  const [methods, { variables, hashes }] = await Promise.all([
    rpc.getContractMethods(name),
    rpc.getContractVars(name),
  ]);
  await rpc.requireChainId(chainId);
  return { methods, variables: [...variables, ...hashes] };
}

export function useContractExplorer(
  activeFile: ContractFile | null,
  networkOrigin: ChainOrigin | null,
  rpc: IdeRpc,
  log: (type: "error" | "info", message: string) => void,
) {
  const file = activeFile?.fromChain && sameChainOrigin(activeFile.origin, networkOrigin) ? activeFile : null;
  const [result, setResult] = useState<{ file: ContractFile; rpc: IdeRpc; data: ExplorerData } | null>(null);

  useEffect(() => {
    const chainId = file?.origin?.chainId;
    if (!file || !chainId) return;
    let active = true;
    void loadExplorer(rpc, file.name, chainId).then((data) => {
      if (!active) return;
      setResult({ file, rpc, data });
      log("info", `${file.name}: ${data.methods.length} callable, ${data.variables.length} variables`);
    }).catch((error: unknown) => {
      if (!active) return;
      setResult(null);
      log("error", `Failed: ${error instanceof Error ? error.message : String(error)}`);
    });
    return () => { active = false; };
  }, [file, rpc, log]);

  return {
    file,
    data: result?.file === file && result.rpc === rpc ? result.data : null,
  };
}
