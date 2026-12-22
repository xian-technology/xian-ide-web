import type { Theme } from "../hooks/useTheme";
import { lookupsFor, matchCommands, type SearchableCommand } from "./commands";
import type { ContractFile } from "./contract-files";
import { TEMPLATES } from "./contract-templates";
import { MOD, SHIFT } from "./platform";

export interface IdeCommand extends SearchableCommand { shortcut?: string; run: () => void }

export interface CommandActions {
  deploy: () => void;
  showProblems: () => void;
  selectFile: (id: string) => void;
  createDraft: (name: string, code: string) => void;
  connectWallet: () => void;
  disconnectWallet: () => void;
  chooseNetwork: () => void;
  toggleTheme: () => void;
  openContract: (name: string) => void;
  readState: (key: string) => void;
}

export interface CommandContext {
  files: readonly ContractFile[];
  activeFile: ContractFile | null;
  walletConnected: boolean;
  theme: Theme;
  actions: CommandActions;
}

function contractCommands({ activeFile, actions }: CommandContext): IdeCommand[] {
  if (!activeFile) return [];
  const problems = { id: "problems", group: "Contract", label: "Show problems", shortcut: `${MOD}${SHIFT}L`, run: actions.showProblems };
  if (activeFile.fromChain) return [problems];
  return [{ id: "deploy", group: "Contract", label: "Deploy this draft", shortcut: `${MOD}${SHIFT}D`, run: actions.deploy }, problems];
}

export function ideCommands(context: CommandContext): IdeCommand[] {
  const { files, activeFile, walletConnected, theme, actions } = context;
  return [
    ...contractCommands(context),
    ...files.filter((file) => file !== activeFile)
      .map(({ id, name }) => ({ id: `file-${id}`, group: "Go to", label: name, run: () => actions.selectFile(id) })),
    ...TEMPLATES.map(({ id, name, code }) => (
      { id: `new-${id}`, group: "New draft", label: name, run: () => actions.createDraft(`${id}.py`, code) }
    )),
    walletConnected
      ? { id: "wallet", group: "Wallet", label: "Disconnect wallet", run: actions.disconnectWallet }
      : { id: "wallet", group: "Wallet", label: "Connect wallet", run: actions.connectWallet },
    { id: "network", group: "Network", label: "Change network", run: actions.chooseNetwork },
    { id: "theme", group: "View", label: theme === "dark" ? "Use light theme" : "Use dark theme", run: actions.toggleTheme },
  ];
}

/** Commands for what was typed, such as opening a contract of that name. */
export function lookupCommands(query: string, actions: Pick<CommandActions, "openContract" | "readState">): IdeCommand[] {
  const { contract, stateKey } = lookupsFor(query);
  if (contract) {
    return [{ id: "open", group: "On chain", label: `Open contract ${contract}`, run: () => actions.openContract(contract) }];
  }
  if (stateKey) {
    return [{ id: "read", group: "On chain", label: `Read state ${stateKey}`, run: () => actions.readState(stateKey) }];
  }
  return [];
}

/** What the palette lists for the typed text. */
export function commandsFor(query: string, context: CommandContext): IdeCommand[] {
  return [...matchCommands(ideCommands(context), query), ...lookupCommands(query, context.actions)];
}
