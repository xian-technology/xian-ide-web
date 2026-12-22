import { readContractMethods, type ContractMethods } from "@xian-tech/types/contract-arguments";

import {
  compileContractArtifacts, compilerErrorMessage, diagnoseContract, toEditorDiagnostic, type EditorDiagnostic,
} from "./compiler";

export interface ContractCheck {
  diagnostics: EditorDiagnostic[];
  /** What the compiled contract offers, or null when it does not compile. */
  methods: ContractMethods | null;
}

function compiledMethods(name: string, source: string): ContractMethods {
  const { vm_ir_json } = compileContractArtifacts(name, source);
  if (!vm_ir_json) throw new Error("Compiler returned no contract IR");
  return readContractMethods(vm_ir_json);
}

export function checkContract(name: string, source: string): ContractCheck {
  const lines = source.split(/\r\n|\r|\n/);
  const found = diagnoseContract(name, source);
  const diagnostics = found.map((diagnostic) => toEditorDiagnostic(diagnostic, lines));
  if (found.some(({ severity }) => severity === "error")) return { diagnostics, methods: null };
  try {
    return { diagnostics, methods: compiledMethods(name, source) };
  } catch (error) {
    const failure = { severity: "error" as const, code: "compile", message: compilerErrorMessage(error) };
    return { diagnostics: [...diagnostics, toEditorDiagnostic(failure, lines)], methods: null };
  }
}

/** The 1-based line that defines a top-level function. */
export function definitionLine(source: string, name: string): number | null {
  const index = source.split(/\r\n|\r|\n/).findIndex((line) => /^def\s+(\w+)/.exec(line)?.[1] === name);
  return index === -1 ? null : index + 1;
}

export function signature(argumentNames: readonly string[]): string {
  return `(${argumentNames.join(", ")})`;
}
