import { normalizeRpcUrl, type ChainOrigin } from "./network";

interface EditorFile {
  id: string;
  name: string;
  code: string;
  dirty: boolean;
}

export interface ChainContractFile extends EditorFile {
  fromChain: true;
  origin: ChainOrigin | null;
}

export type ContractFile = ChainContractFile | (EditorFile & {
  fromChain: false;
  deploymentName?: string;
});

function restoreOrigin(origin: unknown): ChainOrigin | null {
  if (!origin || typeof origin !== "object") return null;
  const { rpcUrl, chainId } = origin as Record<string, unknown>;
  if (typeof rpcUrl !== "string" || typeof chainId !== "string" || !chainId.trim()) return null;
  const url = normalizeRpcUrl(rpcUrl);
  return url ? { rpcUrl: url, chainId } : null;
}

function restoreFile(value: unknown): ContractFile | null {
  if (!value || typeof value !== "object") return null;
  const { id, name, code, fromChain, origin, deploymentName } = value as Record<string, unknown>;
  if (typeof id !== "string" || typeof name !== "string" || typeof code !== "string") return null;
  const file = { id, name, code, dirty: false };
  const snapshot = fromChain === true || (fromChain !== false && !name.toLowerCase().endsWith(".py"));
  if (snapshot) return { ...file, fromChain: true, origin: restoreOrigin(origin) };
  return {
    ...file,
    fromChain: false,
    ...(typeof deploymentName === "string" ? { deploymentName } : {}),
  };
}

export function restoreContractFiles(value: unknown): ContractFile[] {
  if (!Array.isArray(value)) return [];
  return value.map(restoreFile).filter((file) => file !== null);
}
