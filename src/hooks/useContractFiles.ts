import { useCallback } from "react";

import { restoreContractFiles, type ContractFile } from "../lib/contract-files";
import { uniqueFileName } from "../lib/contract-names";
import { sameChainOrigin, type ChainOrigin } from "../lib/network";
import { useStoredState } from "./useStoredState";

export type FilePlacement = "before" | "after";
export interface ClosedFile { file: ContractFile; index: number }

const newId = () => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const storedId = (stored: unknown) => (typeof stored === "string" ? stored : null);

function moved(files: ContractFile[], sourceId: string, targetId: string, placement: FilePlacement): ContractFile[] {
  const source = files.find(({ id }) => id === sourceId);
  const others = files.filter(({ id }) => id !== sourceId);
  const target = others.findIndex(({ id }) => id === targetId);
  if (!source || target === -1) return files;
  return others.toSpliced(placement === "after" ? target + 1 : target, 0, source);
}

/** The drafts and on-chain snapshots kept in this browser. */
export function useContractFiles() {
  const [files, setFiles] = useStoredState("xian-ide-files", restoreContractFiles);
  const [selectedId, setActiveFileId] = useStoredState("xian-ide-active-file", storedId);
  const activeFile = files.find(({ id }) => id === selectedId) ?? null;

  const createDraft = useCallback((name: string, code: string) => {
    const id = newId();
    setFiles((current) => [
      ...current,
      { id, name: uniqueFileName(name, current.map((file) => file.name)), code, fromChain: false },
    ]);
    setActiveFileId(id);
  }, [setActiveFileId, setFiles]);

  /** Show an on-chain source, reusing the snapshot that already holds it. */
  const openSnapshot = useCallback((name: string, code: string, origin: ChainOrigin) => {
    const open = files.find((file) => file.fromChain && file.name === name && file.code === code
      && sameChainOrigin(file.origin, origin));
    const id = open?.id ?? newId();
    if (!open) setFiles((current) => [...current, { id, name, code, fromChain: true, origin }]);
    setActiveFileId(id);
  }, [files, setActiveFileId, setFiles]);

  const updateDraft = useCallback((
    id: string,
    changes: { code?: string; name?: string; deploymentName?: string },
  ) => {
    setFiles((current) => current.map((file) => (file.id === id && !file.fromChain ? { ...file, ...changes } : file)));
  }, [setFiles]);

  const reorderFile = useCallback((sourceId: string, targetId: string, placement: FilePlacement) => {
    setFiles((current) => moved(current, sourceId, targetId, placement));
  }, [setFiles]);

  const closeFile = useCallback((id: string): ClosedFile | null => {
    const index = files.findIndex((file) => file.id === id);
    const file = files[index];
    if (!file) return null;
    const remaining = files.toSpliced(index, 1);
    setFiles(remaining);
    if (id === selectedId) setActiveFileId((remaining[index] ?? remaining.at(-1))?.id ?? null);
    return { file, index };
  }, [files, selectedId, setActiveFileId, setFiles]);

  const restoreFile = useCallback(({ file, index }: ClosedFile) => {
    setFiles((current) => (current.some(({ id }) => id === file.id) ? current : current.toSpliced(index, 0, file)));
    setActiveFileId(file.id);
  }, [setActiveFileId, setFiles]);

  return {
    files, activeFile, setActiveFileId, createDraft, openSnapshot, updateDraft, reorderFile, closeFile, restoreFile,
  };
}
