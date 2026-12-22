import { useEffect, useState } from "react";
import type { ContractMethods } from "@xian-tech/types/contract-arguments";

import { checkContract, type ContractCheck } from "../lib/contract-check";
import type { ContractFile } from "../lib/contract-files";
import { contractStem } from "../lib/contract-names";

const TYPING_PAUSE_MS = 300;

interface Latest {
  fileId: string;
  code: string;
  check: ContractCheck;
  /** What the contract offered when it last compiled, so forms stay put while it is being edited. */
  methods: ContractMethods | null;
}

/** Compile the open contract whenever typing pauses. */
export function useContractCheck(file: ContractFile | null) {
  const [latest, setLatest] = useState<Latest | null>(null);
  const fileId = file?.id;
  const code = file?.code;
  const name = file ? contractStem(file.name) || "contract" : "contract";

  useEffect(() => {
    if (fileId === undefined || code === undefined) return;
    const timer = setTimeout(() => {
      const check = checkContract(name, code);
      setLatest((previous) => ({
        fileId, code, check, methods: check.methods ?? (previous?.fileId === fileId ? previous.methods : null),
      }));
    }, TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [fileId, code, name]);

  const current = latest?.fileId === fileId ? latest : null;
  return {
    check: current?.check ?? null,
    methods: current?.methods ?? null,
    checking: file !== null && current?.code !== code,
  };
}
