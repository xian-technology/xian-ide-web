import { normalizeRpcUrl, type ChainOrigin } from "./network";

interface EditorFile {
  id: string;
  name: string;
  code: string;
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
  const file = { id, name, code };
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

export type FilePlacement = "before" | "after";

/** `files` with one of them put before or after another. */
export function moveFile(
  files: ContractFile[], sourceId: string, targetId: string, placement: FilePlacement,
): ContractFile[] {
  const source = files.find(({ id }) => id === sourceId);
  const others = files.filter(({ id }) => id !== sourceId);
  const target = others.findIndex(({ id }) => id === targetId);
  if (!source || target === -1) return files;
  return others.toSpliced(placement === "after" ? target + 1 : target, 0, source);
}
