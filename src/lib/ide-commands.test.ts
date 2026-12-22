import { describe, expect, it, vi } from "vitest";

import type { ContractFile } from "./contract-files";
import { commandsFor, ideCommands, lookupCommands, type CommandContext } from "./ide-commands";

const draft: ContractFile = { id: "d", name: "token.py", code: "", fromChain: false };
const snapshot: ContractFile = { id: "s", name: "con_pairs", code: "", fromChain: true, origin: null };

function context(state: Partial<CommandContext> = {}) {
  const actions = {
    deploy: vi.fn(), showProblems: vi.fn(), selectFile: vi.fn(), createDraft: vi.fn(), connectWallet: vi.fn(),
    disconnectWallet: vi.fn(), chooseNetwork: vi.fn(), toggleTheme: vi.fn(), openContract: vi.fn(), readState: vi.fn(),
  };
  return { files: [draft, snapshot], activeFile: draft, walletConnected: false, theme: "dark" as const, actions, ...state };
}
const labels = (state?: Partial<CommandContext>) => ideCommands(context(state)).map(({ label }) => label);

describe("the command list", () => {
  it("offers only what applies to the open contract", () => {
    expect(labels()).toEqual(expect.arrayContaining(["Deploy this draft", "Show problems", "con_pairs"]));
    expect(labels()).not.toContain("token.py");
    expect(labels({ activeFile: snapshot })).not.toContain("Deploy this draft");
    expect(labels({ activeFile: snapshot })).toEqual(expect.arrayContaining(["Show problems", "token.py"]));
    expect(labels({ activeFile: null })).not.toContain("Show problems");
  });

  it("names what the wallet and theme commands will do", () => {
    expect(labels()).toEqual(expect.arrayContaining(["Connect wallet", "Use light theme"]));
    expect(labels({ walletConnected: true, theme: "light" }))
      .toEqual(expect.arrayContaining(["Disconnect wallet", "Use dark theme"]));
  });

  it("runs the matching action", () => {
    const state = context();
    const run = (label: string) => ideCommands(state).find((command) => command.label === label)?.run();
    run("con_pairs");
    expect(state.actions.selectFile).toHaveBeenCalledWith("s");
    run("Storage");
    expect(state.actions.createDraft).toHaveBeenCalledWith("storage.py", expect.stringContaining("Storage"));
  });

  it("has a distinct id for every command", () => {
    const ids = ideCommands(context()).map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("commands made from the typed text", () => {
  it("opens a contract or reads a state key", () => {
    const { actions } = context();
    const [open] = lookupCommands("con_token", actions);
    expect(open?.label).toBe("Open contract con_token");
    open?.run();
    expect(actions.openContract).toHaveBeenCalledWith("con_token");
    const [read] = lookupCommands("currency.balances:a", actions);
    expect(read?.label).toBe("Read state currency.balances:a");
    read?.run();
    expect(actions.readState).toHaveBeenCalledWith("currency.balances:a");
    expect(lookupCommands("two words", actions)).toEqual([]);
  });

  it("lists them after the matching commands", () => {
    expect(commandsFor("token", context()).map(({ label }) => label)).toEqual(["Token", "Open contract token"]);
  });
});
