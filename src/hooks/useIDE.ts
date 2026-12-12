import { useState, useCallback, useEffect, useRef } from "react";
import { displayValue } from "../lib/contract-args";
import { restoreContractFiles, type ContractFile } from "../lib/contract-files";
import type { ChainOrigin } from "../lib/network";
import * as wallet from "../lib/wallet";
import {
  compilerErrorMessage,
  toEditorDiagnostic,
  type EditorDiagnostic,
} from "../lib/compiler";
import {
  diagnoseContractInBrowser,
} from "../lib/compiler-client";
import { deployContractSource, executeContractCall } from "../lib/deployment";
import { useContractExplorer } from "./useContractExplorer";
import { useNetwork } from "./useNetwork";

type FilePlacement = "before" | "after";

export interface ConsoleEntry {
  id: string;
  type: "info" | "success" | "error" | "result";
  message: string;
  timestamp: number;
}

export interface ContractMethod {
  name: string;
  arguments: Array<{ name: string; type: string }>;
}

const STORAGE_FILES = "xian-ide-files";
const STORAGE_ACTIVE = "xian-ide-active-file";

function loadFiles(): ContractFile[] {
  try {
    const raw = localStorage.getItem(STORAGE_FILES);
    if (!raw) return [];
    return restoreContractFiles(JSON.parse(raw));
  } catch {
    return [];
  }
}

function loadActiveId(files: ContractFile[]): string | null {
  try {
    const id = localStorage.getItem(STORAGE_ACTIVE);
    if (!id) return null;
    return files.some((f) => f.id === id) ? id : null;
  } catch {
    return null;
  }
}

function contractNameFromFileName(name: string): string {
  return name.replace(/\.s\.py$/i, "").replace(/\.py$/i, "").trim();
}

export function useIDE() {
  // Files (persisted) — lazy init reads localStorage once
  const [files, setFiles] = useState<ContractFile[]>(loadFiles);
  const [activeFileId, setActiveFileId] = useState<string | null>(() =>
    loadActiveId(loadFiles())
  );

  // Console
  const [console, setConsole] = useState<ConsoleEntry[]>([]);

  // Wallet
  const [walletAccount, setWalletAccount] = useState<string | null>(null);
  const walletConnected = walletAccount !== null;

  // Loading states
  const [deploying, setDeploying] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [checking, setChecking] = useState(false);
  const deployingRef = useRef(false);
  const executingRef = useRef(false);
  const loadRequestRef = useRef(0);

  // Compiler diagnostics keyed by file id, so they stay scoped per editor tab.
  const [diagnosticsByFile, setDiagnosticsByFile] = useState<Record<string, EditorDiagnostic[]>>({});
  const diagnostics = activeFileId ? diagnosticsByFile[activeFileId] ?? [] : [];

  // Random ID — collision-free without needing to inspect persisted files
  const genId = () =>
    `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  // Persist
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FILES, JSON.stringify(files));
    } catch { /* quota or disabled */ }
  }, [files]);
  useEffect(() => {
    try {
      if (activeFileId) localStorage.setItem(STORAGE_ACTIVE, activeFileId);
      else localStorage.removeItem(STORAGE_ACTIVE);
    } catch { /* ignore */ }
  }, [activeFileId]);
  // ── Console ────────────────────────────────────────────────

  const log = useCallback((type: ConsoleEntry["type"], message: string) => {
    setConsole((prev) => [
      ...prev,
      { id: `c${Date.now()}-${Math.random()}`, type, message, timestamp: Date.now() },
    ]);
  }, []);

  const clearConsole = useCallback(() => setConsole([]), []);
  const { rpc, networkUrl, networkOrigin, networkOnline, changeNetwork, recordChainId } = useNetwork(log);

  // ── Files ──────────────────────────────────────────────────

  const activeFile = files.find((f) => f.id === activeFileId) ?? null;
  const explorer = useContractExplorer(activeFile, networkOrigin, rpc, log);
  const explorerChain = explorer.file?.origin ?? null;

  const createFile = useCallback(
    (name: string, code: string, origin?: ChainOrigin) => {
      const id = genId();
      const base = { id, name, code, dirty: false };
      const file: ContractFile = origin
        ? { ...base, fromChain: true, origin }
        : { ...base, fromChain: false };
      setFiles((prev) => [...prev, file]);
      setActiveFileId(id);
      return id;
    },
    []
  );

  const updateFileCode = useCallback((id: string, code: string) => {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === id && !f.fromChain ? { ...f, code, dirty: false } : f
      )
    );
  }, []);

  const renameFile = useCallback((id: string, name: string) => {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === id && !f.fromChain ? { ...f, name } : f
      )
    );
  }, []);

  const updateDeploymentName = useCallback((id: string, deploymentName: string) => {
    setFiles((prev) => prev.map((file) => (
      file.id === id && !file.fromChain ? { ...file, deploymentName } : file
    )));
  }, []);

  const reorderFile = useCallback(
    (sourceId: string, targetId: string, placement: FilePlacement) => {
      if (sourceId === targetId) return;
      setFiles((prev) => {
        const source = prev.find((f) => f.id === sourceId);
        if (!source) return prev;
        const withoutSource = prev.filter((f) => f.id !== sourceId);
        const targetIndex = withoutSource.findIndex((f) => f.id === targetId);
        if (targetIndex === -1) return prev;
        const insertAt = placement === "after" ? targetIndex + 1 : targetIndex;
        return [
          ...withoutSource.slice(0, insertAt),
          source,
          ...withoutSource.slice(insertAt),
        ];
      });
    },
    []
  );

  const closeFile = useCallback(
    (id: string) => {
      setFiles((prev) => prev.filter((f) => f.id !== id));
      setDiagnosticsByFile((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      if (activeFileId === id) {
        setActiveFileId(() => {
          const remaining = files.filter((f) => f.id !== id);
          return remaining.length > 0 ? remaining[remaining.length - 1]!.id : null;
        });
      }
    },
    [activeFileId, files]
  );

  const markFileSaved = useCallback((id: string) => {
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, dirty: false } : f)));
  }, []);

  // ── Wallet ─────────────────────────────────────────────────

  const connectWallet = useCallback(async () => {
    try {
      const accounts = await wallet.connect();
      const account = accounts[0];
      if (account) {
        setWalletAccount(account);
        log("success", `Wallet connected: ${account.slice(0, 8)}...${account.slice(-6)}`);
      }
    } catch (e) {
      log("error", `Wallet: ${e instanceof Error ? e.message : "Connection failed"}`);
    }
  }, [log]);

  useEffect(() => {
    if (walletConnected) {
      return wallet.onAccountsChanged(([account]) => setWalletAccount(account ?? null));
    }
  }, [walletConnected]);

  const disconnectWallet = useCallback(() => {
    setWalletAccount(null);
    log("info", "Wallet disconnected");
  }, [log]);

  // ── Contract Explorer ──────────────────────────────────────

  const loadContractFromChain = useCallback(
    async (contractName: string) => {
      const requestId = ++loadRequestRef.current;
      try {
        log("info", `Loading ${contractName} from chain...`);
        const chainId = await rpc.requireChainId();
        const source = await rpc.getContractSource(contractName);
        await rpc.requireChainId(chainId);
        if (requestId !== loadRequestRef.current) return;
        recordChainId(chainId);
        if (!source) {
          log("error", `Contract "${contractName}" not found`);
          return;
        }
        createFile(contractName, source, { rpcUrl: networkUrl, chainId });
        log("success", `Loaded ${contractName}`);
      } catch (e) {
        if (requestId === loadRequestRef.current) {
          log("error", `Failed to load: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    },
    [createFile, log, networkUrl, recordChainId, rpc]
  );

  // ── Simulate ───────────────────────────────────────────────

  const simulateCall = useCallback(
    async (func: string, kwargs: Record<string, unknown>) => {
      if (!explorer.file || !explorerChain) return null;
      const contract = explorer.file.name;
      if (!walletAccount) {
        log("error", "Connect wallet first");
        return null;
      }
      setSimulating(true);
      try {
        await rpc.requireChainId(explorerChain.chainId);
        log("info", `Simulating ${contract}.${func}(${JSON.stringify(kwargs)})...`);
        const result = await rpc.simulate({
          sender: walletAccount,
          contract,
          function: func,
          kwargs,
        });
        await rpc.requireChainId(explorerChain.chainId);
        if (result.success) {
          log("success", `Simulation OK — ${result.chiUsed} chi used`);
          if (result.result !== null && result.result !== undefined) {
            log("result", displayValue(result.result, 2));
          }
        } else {
          log("error", `Simulation failed: ${result.error ?? "Unknown error"}`);
        }
        return result;
      } catch (e) {
        log("error", `Simulation error: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      } finally {
        setSimulating(false);
      }
    },
    [explorer.file, explorerChain, walletAccount, log, rpc]
  );

  // ── Deploy ─────────────────────────────────────────────────

  const deployContract = useCallback(
    async (name: string, code: string, expectedChainId: string, constructorArgs?: Record<string, unknown>) => {
      if (!walletAccount) {
        log("error", "Connect wallet first");
        return;
      }
      if (deployingRef.current) {
        log("info", "Deploy already in progress");
        return;
      }
      deployingRef.current = true;
      setDeploying(true);
      try {
        log("info", `Submitting ${name} source...`);
        const result = await deployContractSource({
          chainId: await rpc.requireChainId(expectedChainId),
          expectedSender: walletAccount,
          name,
          source: code,
          constructorArgs,
          sendCall: wallet.sendCall,
        });
        if (result.status === "pending") log("info", `${name} deployment pending (${result.txHash})`);
        else log("success", `${name} deployed`);
        log("result", displayValue(result, 2));
      } catch (e) {
        log("error", `Deploy failed: ${compilerErrorMessage(e)}`);
      } finally {
        deployingRef.current = false;
        setDeploying(false);
      }
    },
    [log, rpc, walletAccount]
  );

  // ── Execute function on-chain ──────────────────────────────

  const executeFunction = useCallback(
    async (func: string, kwargs: Record<string, unknown>, chi?: number) => {
      if (!explorer.file || !explorerChain) return;
      const contract = explorer.file.name;
      if (!walletAccount) {
        log("error", "Connect wallet first");
        return;
      }
      if (executingRef.current) {
        log("info", "Execute already in progress");
        return;
      }
      executingRef.current = true;
      setExecuting(true);
      try {
        log("info", `Simulating ${contract}.${func}()...`);

        const result = await executeContractCall({
          rpc,
          expectedChainId: explorerChain.chainId,
          sender: walletAccount,
          contract,
          function: func,
          kwargs,
          chi,
          sendCall: wallet.sendCall,
        });

        if (result.status === "pending") log("info", `${contract}.${func}() pending (${result.txHash})`);
        else log("success", `${contract}.${func}() executed`);
        log("result", displayValue(result, 2));
      } catch (e) {
        log("error", `Execute failed: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        executingRef.current = false;
        setExecuting(false);
      }
    },
    [explorer.file, explorerChain, walletAccount, log, rpc]
  );

  // ── Query state ────────────────────────────────────────────

  const queryState = useCallback(
    async (key: string) => {
      try {
        const result = await rpc.getState(key);
        log("result", `[${networkUrl}] ${key} = ${displayValue(result)}`);
        return result;
      } catch (e) {
        log("error", `Query failed: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      }
    },
    [log, networkUrl, rpc]
  );

  const checkCurrentFile = useCallback(async () => {
    if (!activeFile) { log("error", "No file open"); return; }
    const fileId = activeFile.id;
    const moduleName = contractNameFromFileName(activeFile.name) || "contract";
    setChecking(true);
    try {
      const result = await diagnoseContractInBrowser(moduleName, activeFile.code);
      const sourceLines = activeFile.code.split(/\r\n|\r|\n/);
      const editorDiagnostics = result.map((diagnostic) => toEditorDiagnostic(diagnostic, sourceLines));
      if (editorDiagnostics.length === 0) {
        log("success", "Compiler check passed — no diagnostics");
        setDiagnosticsByFile((prev) => ({ ...prev, [fileId]: [] }));
      } else {
        for (const diagnostic of editorDiagnostics) {
          const loc = diagnostic.line
            ? ` (line ${diagnostic.line}:${diagnostic.col})`
            : "";
          log(diagnostic.severity === "warning" ? "info" : "error", `[${diagnostic.code}]${loc} ${diagnostic.message}`);
        }
        const hasErrors = editorDiagnostics.some((diagnostic) => diagnostic.severity === "error");
        log(hasErrors ? "error" : "info", `Compiler: ${editorDiagnostics.length} diagnostic(s)`);
        setDiagnosticsByFile((prev) => ({ ...prev, [fileId]: editorDiagnostics }));
      }
    } catch (e) {
      log("error", `Compiler check failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setChecking(false);
    }
  }, [activeFile, log]);

  return {
    // Files
    files,
    activeFile,
    activeFileId,
    setActiveFileId,
    createFile,
    updateFileCode,
    renameFile,
    updateDeploymentName,
    reorderFile,
    closeFile,
    markFileSaved,

    // Console
    console,
    log,
    clearConsole,

    // Wallet
    walletConnected,
    walletAccount,
    connectWallet,
    disconnectWallet,

    // Network
    networkUrl,
    networkOrigin,
    networkOnline,
    changeNetwork,

    // Explorer
    explorer,
    loadContractFromChain,

    // Actions
    simulateCall,
    deployContract,
    executeFunction,
    queryState,
    deploying,
    simulating,
    executing,

    // Compiler diagnostics
    checking,
    diagnostics,
    checkCurrentFile,
  };
}
