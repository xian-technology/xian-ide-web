import type { ContractFile } from "./contract-files";

const PREFIX = "con_";
const MAX_LENGTH = 64;

/** The file name without its `.py` or `.s.py` ending. */
export function contractStem(fileName: string): string {
  return fileName.trim().replace(/(\.s)?\.py$/i, "").trim();
}

export function draftFileName(typed: string): string | null {
  const stem = contractStem(typed);
  return stem ? `${stem}.py` : null;
}

export function uniqueFileName(wanted: string, taken: readonly string[]): string {
  let name = wanted;
  for (let copy = 2; taken.includes(name); copy += 1) name = `${contractStem(wanted)}_${copy}.py`;
  return name;
}

/** The draft name for an editable copy of an on-chain contract. */
export function copyFileName(contract: string): string {
  return `${contract.replace(/^con_/, "")}.py`;
}

export function defaultDeploymentName(fileName: string): string {
  const stem = contractStem(fileName).toLowerCase().replace(/[^a-z0-9_]/g, "_");
  return (stem.startsWith(PREFIX) ? stem : `${PREFIX}${stem}`).slice(0, MAX_LENGTH);
}

/** The name the contract has, or will get, on the network. */
export function deploymentName(file: ContractFile): string {
  return file.fromChain ? file.name : file.deploymentName ?? defaultDeploymentName(file.name);
}

/** Why the `submission` contract would refuse this name, or null when it is accepted. */
export function deploymentNameError(name: string): string | null {
  if (!name) return "Enter a name for the contract.";
  if (!name.startsWith(PREFIX) || name === PREFIX) return "Start the name with con_, for example con_token.";
  if (/[^a-z0-9_]/.test(name)) return "Use only lowercase letters, digits and underscores.";
  if (name.length > MAX_LENGTH) return `Use at most ${MAX_LENGTH} characters.`;
  return null;
}
