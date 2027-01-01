// @vitest-environment jsdom
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import { compileContractArtifacts } from "./lib/compiler";

// A busy machine must not fail a test that only waits for the page.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

/** Monaco needs a real browser. What it shows and reports is a text field to the rest of the page. */
vi.mock("./editor/ContractEditor", () => ({
  ContractEditor: ({ file, diagnostics, onChange }: {
    file: { id: string; name: string; code: string; fromChain: boolean };
    diagnostics: readonly { message: string }[];
    onChange: (id: string, code: string) => void;
  }) => (
    <textarea
      aria-label="Source" value={file.code} readOnly={file.fromChain} data-marks={diagnostics.length}
      onChange={(event) => onChange(file.id, event.target.value)}
    />
  ),
}));

const LOCAL = "http://127.0.0.1:26657";
const OTHER = "https://rpc.example.org";
const ACCOUNT = "0123456789abcdef".repeat(4);
const HASH = "A1B2C3D4".repeat(8);
const VAULT = `owner = Variable()
balances = Hash(default_value=0)

@construct
def seed(limit: int):
    owner.set(ctx.caller)

@export
def balance_of(address: str):
    return balances[address]
`;

interface Intent {
  chainId: string; expectedSender: string; contract: string; function: string; chiSupplied?: number;
  kwargs: Record<string, unknown>;
}

/** The nodes the page can reach, by endpoint; an endpoint that is not listed does not answer. */
let chains: Record<string, { chainId: string; contracts: Record<string, string> }>;
let simulation: { status: number; result: unknown; chi_used: number };
let sent: Intent[];
let answer: (intent: Intent) => Promise<unknown>;
/** Holds back the nodes' answers to matching endpoints or paths until `release`. */
let held: { path: RegExp; until: Promise<void> } | null;
/** What the network did with the transaction `HASH`, once it is confirmed. */
let execution: { code: number; data?: string } | null;
let walletChain: string;
let accountsChanged: ((accounts: string[]) => void) | undefined;

const base64 = (text: string) => Buffer.from(text).toString("base64");
const jsonAnswer = (value: unknown) => ({ code: 0, value: base64(JSON.stringify(value)), info: "json" });
const textAnswer = (value: string) => ({ code: 0, value: base64(value), info: "str" });
const missing = { code: 0, value: "AA==", info: "json" };

function queryNode(contracts: Record<string, string>, path: string) {
  const [, kind, name] = path.split("/");
  if (kind === "simulate_tx") return jsonAnswer(simulation);
  if (kind === "get") return name.endsWith(".owner") || name.endsWith(":alice") ? textAnswer(`value of ${name}`) : missing;
  const source = contracts[name];
  if (source === undefined) return missing;
  switch (kind) {
    case "contract_source": return textAnswer(source);
    case "contract_ir": return textAnswer(compileContractArtifacts(name, source).vm_ir_json);
    case "contract_methods": return jsonAnswer({ methods: [{ name: "balance_of", arguments: [{ name: "address", type: "str" }] }] });
    case "contract_vars": return jsonAnswer({ variables: ["owner"], hashes: ["balances"] });
    default: return missing;
  }
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input));
  const chain = Object.entries(chains).find(([endpoint]) => url.href.startsWith(endpoint))?.[1];
  if (!chain) throw new TypeError("Failed to fetch");
  if (held?.path.test(url.href)) await held.until;
  if (url.pathname === "/status") return Response.json({ result: { node_info: { network: chain.chainId } } });
  if (url.pathname === "/tx") {
    return Response.json(execution
      ? { result: { hash: HASH, height: "7", tx_result: execution } }
      : { error: { code: -32603, data: `tx (${HASH}) not found`, message: "Internal error" } });
  }
  const path: string = url.pathname === "/abci_query"
    ? JSON.parse(url.searchParams.get("path") ?? "")
    : JSON.parse(String(init?.body)).params.path;
  if (held?.path.test(path)) await held.until;
  return Response.json({ result: { response: queryNode(chain.contracts, path) } });
}

function hold(path: RegExp): () => Promise<void> {
  let open = () => {};
  held = { path, until: new Promise((resolve) => { open = resolve; }) };
  return () => act(async () => { open(); await new Promise((resolve) => setTimeout(resolve, 50)); });
}

const committed = async () => ({
  status: "committed", submitted: true, admission: "accepted", finalized: true, txHash: HASH,
  receipt: { success: true, txHash: HASH },
});

const unconfirmed = async () => ({ status: "pending", submitted: true, admission: "accepted", finalized: false, txHash: HASH });

/** A wallet that shares its accounts only with a connected site, as the real one does. */
function installWallet(accounts = [ACCOUNT], connected = false) {
  const provider = {
    request: async ({ method, params }: { method: string; params?: { intent: Intent }[] }) => {
      if (/requestAccounts|connect$/i.test(method)) connected = !/disconnect/i.test(method);
      if (/chainId/i.test(method)) return walletChain;
      if (/info/i.test(method)) return { accounts, connected, capabilities: { sendCall: true, expectedSender: true } };
      if (!/send/i.test(method)) return connected ? accounts : [];
      const intent = (params as { intent: Intent }[])[0].intent;
      sent.push(intent);
      return answer(intent);
    },
    on: (event: string, listener: (accounts: string[]) => void) => { if (event === "accountsChanged") accountsChanged = listener; },
    removeListener: () => { accountsChanged = undefined; },
  };
  const providers = [{ metadata: { id: "fake", name: "Fake" }, provider }];
  Object.assign(window, { xian: { provider, providers }, xianProviders: providers });
}

declare const jsdom: { window: Window };

beforeEach(() => {
  // Node has a `localStorage` of its own that hides the browser's.
  vi.stubGlobal("localStorage", jsdom.window.localStorage);
  localStorage.clear();
  chains = { [LOCAL]: { chainId: "chain-1", contracts: { con_vault: VAULT } } };
  simulation = { status: 0, result: 42, chi_used: 1184 };
  sent = [];
  walletChain = "chain-1";
  held = null;
  execution = null;
  answer = async (intent) => {
    if (intent.function === "submit_contract") chains[LOCAL].contracts[String(intent.kwargs.name)] = String(intent.kwargs.code);
    return committed();
  };
  vi.stubGlobal("fetch", fakeFetch);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  Element.prototype.scrollIntoView = () => {};
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; this.dispatchEvent(new Event("close")); };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, "xian");
  Reflect.deleteProperty(window, "xianProviders");
});

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.click(await button(name));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const source = () => screen.getByLabelText<HTMLTextAreaElement>("Source");
const openPalette = () => fireEvent.keyDown(window, { key: "k", ctrlKey: true, metaKey: true });
const choose = async (query: string, command: string | RegExp) => {
  openPalette();
  fireEvent.change(await screen.findByRole("combobox"), { target: { value: query } });
  fireEvent.click(screen.getByRole("option", { name: command }));
};

async function startToken() {
  render(<App />);
  await press(/^Token/);
  await button("Compiles");
}

async function openVault() {
  render(<App />);
  const start = await screen.findByRole("main");
  fireEvent.change(within(start).getByLabelText("Name of a contract on the network"), { target: { value: "con_vault" } });
  fireEvent.click(within(start).getByRole("button", { name: "Open contract" }));
  await screen.findByText("Read-only, from chain-1");
}

const connectWallet = () => choose("connect wallet", /^Connect wallet/);

async function startVaultDraft() {
  await openVault();
  await press("Edit a copy");
  await screen.findByLabelText(/^limit/);
}

describe("writing a contract and putting it on-chain", () => {
  it("leads from a template to the deployed contract", async () => {
    installWallet();
    await startToken();
    await connectWallet();
    await press("Deploy con_token");

    await screen.findByText("con_token is on-chain");
    expect(sent).toEqual([{
      chainId: "chain-1", expectedSender: ACCOUNT, contract: "submission", function: "submit_contract",
      kwargs: { name: "con_token", code: source().value },
    }]);
    await press("Open con_token");
    await screen.findByText("Read-only, from chain-1");
  });

  it("asks for constructor arguments before the wallet does", async () => {
    installWallet();
    await startVaultDraft();
    await connectWallet();
    await press(/^Deploy con_/);
    expect(screen.getByLabelText(/^limit/).getAttribute("aria-invalid")).toBe("true");
    expect(sent).toEqual([]);

    type(/^limit/, "9007199254740993");
    await press(/^Deploy con_/);
    await screen.findByText(/is on-chain$/);
    expect(sent[0].kwargs.constructor_args).toEqual({ limit: { __big_int__: "9007199254740993" } });
  });

  it("points at what stops the contract from compiling, and keeps the typed arguments", async () => {
    await startVaultDraft();
    type(/^limit/, "7");
    fireEvent.change(source(), { target: { value: `${VAULT}\nimport os\n` } });
    await press(/^Show (the|\d+) problem/);
    const problems = await screen.findAllByRole("button", { name: /Line \d+$/ });
    expect(source().dataset.marks).toBe(String(problems.length));
    expect(screen.getByLabelText<HTMLInputElement>(/^limit/).value).toBe("7");
  });

  it("keeps the transaction of a deployment the network has not confirmed", async () => {
    installWallet();
    answer = unconfirmed;
    await startToken();
    await connectWallet();
    await press("Deploy con_token");
    await screen.findByText("con_token was sent");
    expect(screen.getByText("A1B2C3…C3D4")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /^Activity/ }));
    expect(screen.getByText("con_token is awaiting confirmation").closest("li")?.dataset.type).toBe("info");
    execution = { code: 0 };
    await screen.findByText("con_token is on-chain");
    expect(screen.getByText("con_token deployed").closest("li")?.dataset.type).toBe("success");
  });

  it("says why a deployment failed, in the wallet or later on the network", async () => {
    installWallet();
    answer = async () => { throw new Error("user rejected the request"); };
    await startToken();
    await connectWallet();
    await press("Deploy con_token");
    await screen.findByText("con_token was not deployed");
    expect(screen.getByText("You declined this in your wallet.")).toBeTruthy();
    answer = async () => { throw new Error("The connection broke."); };
    await press("Deploy con_token");
    await screen.findByText("No answer from the wallet about con_token");
    expect(screen.queryByText("con_token was not deployed")).toBeNull();
    answer = unconfirmed;
    await press("Deploy con_token");
    await screen.findByText("con_token was sent");
    execution = { code: 1, data: base64(JSON.stringify({ status: 1, result: "AssertionError('Name taken.')" })) };
    await screen.findByText("con_token was not deployed");
    expect(screen.getByText(/Name taken\./)).toBeTruthy();
    expect(await button("Deploy con_token")).toBeTruthy();
  });

  it("does not call edited code compiled before it was checked", async () => {
    await startToken();
    fireEvent.change(source(), { target: { value: `${source().value}\n` } });
    expect(screen.getByRole("button", { name: "Checking" })).toBeTruthy();
    expect(await button("Compiles")).toBeTruthy();
  });

  it("does not sign for a chain the endpoint no longer serves", async () => {
    installWallet();
    await startToken();
    await connectWallet();
    await button("Deploy con_token");
    chains[LOCAL].chainId = "chain-9";
    await press("Deploy con_token");
    await screen.findByText("con_token was not deployed");
    expect(sent).toEqual([]);
  });

  it("asks for one approval at a time", async () => {
    installWallet();
    let approve = () => {};
    answer = () => new Promise((resolve) => { approve = () => resolve(committed()); });
    await startToken();
    await connectWallet();
    await press("Deploy con_token");
    await screen.findByText("Approve con_token in your wallet.");
    fireEvent.keyDown(window, { key: "d", ctrlKey: true, metaKey: true, shiftKey: true });
    await waitFor(() => expect(sent).toHaveLength(1));
    await act(async () => approve());
    await screen.findByText("con_token is on-chain");
    expect(sent).toHaveLength(1);
  });
});

describe("using a deployed contract", () => {
  const openFunction = async () => {
    installWallet();
    await openVault();
    await connectWallet();
    fireEvent.click(await screen.findByRole("button", { name: "balance_of(address)" }));
    type(/^address/, "alice");
  };

  it("simulates without asking for a signature", async () => {
    await openFunction();
    await press("Simulate");
    await screen.findByText("Would succeed");
    expect(screen.getByText("1,184 chi")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /^Activity/ }));
    expect(screen.getByText('Simulating con_vault.balance_of({"address":"alice"})')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it.each(["argument", "account"])("hides a late simulation after changing the %s", async change => {
    await openFunction();
    const release = hold(/simulate_tx/);
    await press("Simulate");
    if (change === "argument") type(/^address/, "bob");
    else act(() => accountsChanged?.(["f".repeat(64)]));
    await release();
    fireEvent.click(screen.getByRole("tab", { name: /^Activity/ }));
    await screen.findByText("con_vault.balance_of simulated, 1184 chi");
    expect(screen.queryByText("Would succeed")).toBeNull();
    expect(sent).toEqual([]);

    await press("Simulate");
    expect(await screen.findByText("Would succeed")).toBeTruthy();
  });

  it("keeps a submitted transaction visible while editing the next call", async () => {
    await openFunction();
    answer = unconfirmed;
    await press("Send transaction");
    await screen.findByText("Sent, awaiting confirmation");
    type(/^address/, "bob");
    expect(screen.getByText("Sent, awaiting confirmation")).toBeTruthy();
    execution = { code: 0 };
    await screen.findByText("Executed on-chain");
  });

  it("sends for the shown account with the simulated cost and a margin", async () => {
    await openFunction();
    await press("Send transaction");
    await screen.findByText("Executed on-chain");
    expect(sent).toEqual([expect.objectContaining({
      chainId: "chain-1", expectedSender: ACCOUNT, contract: "con_vault", function: "balance_of", kwargs: { address: "alice" },
    })]);
    expect(sent[0].chiSupplied).toBeGreaterThan(1184);
  });

  it("stops a call that would fail before the wallet", async () => {
    await openFunction();
    simulation = { status: 1, result: "AssertionError('No balance')", chi_used: 20 };
    await press("Send transaction");
    await screen.findByText(/No balance/);
    expect(screen.getByText("Not executed")).toBeTruthy();
    await press("Simulate");
    await screen.findByText("Would fail");
    expect(sent).toEqual([]);
  });

  it("shows a returned zero as a value", async () => {
    await openFunction();
    simulation = { status: 0, result: 0, chi_used: 20 };
    await press("Simulate");
    await screen.findByText("Would succeed");
    expect(screen.getByText("0", { selector: "pre" })).toBeTruthy();
  });

  it("does not blame the contract when the node cannot simulate", async () => {
    await openFunction();
    simulation = { status: 1, result: "Simulation capacity exceeded on this node; retry later", chi_used: 0 };
    await press("Simulate");
    await screen.findByText("Not simulated");
    await screen.findByText("The node is busy. Try again in a moment.");
    chains = {};
    await press("Simulate");
    await screen.findByText(/Failed to fetch|did not answer|failed/i);
    expect(screen.getByText("Not simulated")).toBeTruthy();
  });

  it("shows a rejection and an unconfirmed transaction where the call was made", async () => {
    await openFunction();
    answer = async () => { throw new Error("user rejected the request"); };
    await press("Send transaction");
    await screen.findByText("You declined this in your wallet.");
    expect(screen.getByText("Not executed")).toBeTruthy();
    answer = async () => { throw new Error("The connection broke."); };
    await press("Send transaction");
    await screen.findByText("No answer from the wallet");
    expect(screen.queryByText("Not executed")).toBeNull();
    expect(screen.getByText(/may have been sent.*The connection broke\./)).toBeTruthy();
    answer = unconfirmed;
    await press("Send transaction");
    await screen.findByText("Sent, awaiting confirmation");
    execution = { code: 1, data: base64(JSON.stringify({ status: 1, result: "AssertionError('Too late.')" })) };
    await screen.findByText("Not executed");
    expect(screen.getByText(/Too late\./)).toBeTruthy();
  });

  it("does not put a late confirmation in place of a newer result", async () => {
    await openFunction();
    answer = unconfirmed;
    await press("Send transaction");
    await screen.findByText("Sent, awaiting confirmation");
    await press("Simulate");
    await screen.findByText("Would succeed");
    fireEvent.click(screen.getByRole("tab", { name: /^Activity/ }));
    execution = { code: 0 };
    await screen.findByText("con_vault.balance_of executed");
    expect(screen.getByText("Would succeed")).toBeTruthy();
  });

  it("signs for the account the wallet switched to", async () => {
    await openFunction();
    const next = "f".repeat(64);
    act(() => accountsChanged?.([next]));
    await press("Send transaction");
    await screen.findByText("Executed on-chain");
    expect(sent[0].expectedSender).toBe(next);
    act(() => accountsChanged?.([]));
    expect(await button("Connect wallet to call")).toBeTruthy();
  });

  it("reads variables at once and records by key", async () => {
    await openVault();
    fireEvent.click(await screen.findByRole("tab", { name: /^State/ }));
    await screen.findByText('"value of con_vault.owner"');
    type("Key in balances", "alice");
    await press("Look up in balances");
    await screen.findByText('"value of con_vault.balances:alice"');
  });

  it.each(["edit", "repeat"])("clears the previous value when I %s a key lookup", async action => {
    await openVault();
    fireEvent.click(await screen.findByRole("tab", { name: /^State/ }));
    type("Key in balances", "alice");
    await press("Look up in balances");
    const result = '"value of con_vault.balances:alice"';
    await screen.findByText(result);

    const release = hold(/balances:alice/);
    if (action === "edit") type("Key in balances", "bob");
    else await press("Look up in balances");
    try {
      expect(screen.queryByText(result)).toBeNull();
    } finally {
      await release();
    }
    if (action === "repeat") expect(await screen.findByText(result)).toBeTruthy();
  });

  it("shows the contract that is open when an earlier one answers late", async () => {
    chains[LOCAL].contracts.con_other = VAULT;
    const release = hold(/contract_methods\/con_vault/);
    await openVault();
    await choose("con_other", /^Open contract con_other/);
    await screen.findByRole("button", { name: "balance_of(address)" });
    await release();
    expect(screen.getByRole("button", { name: "balance_of(address)" })).toBeTruthy();
  });

  it("says when there is no such contract", async () => {
    render(<App />);
    await choose("con_nothing", /^Open contract con_nothing/);
    expect(await screen.findAllByText("There is no contract named con_nothing on chain-1.")).not.toHaveLength(0);
  });

  it("reads a typed state key into the activity", async () => {
    render(<App />);
    await choose("con_vault.balances:alice", /^Read state/);
    await screen.findByText(`[${LOCAL}] con_vault.balances:alice = "value of con_vault.balances:alice"`);
  });
});

describe("networks", () => {
  const connectTo = async (url: string) => {
    await press(/^Network /);
    type("RPC endpoint", url);
    await press("Connect");
  };

  it("does not offer calls to a contract of another network", async () => {
    chains[OTHER] = { chainId: "chain-2", contracts: {} };
    await openVault();
    await screen.findByRole("button", { name: "balance_of(address)" });
    await connectTo(OTHER);
    await screen.findByText("Opened from chain-1");
    expect(screen.queryByRole("button", { name: "balance_of(address)" })).toBeNull();
    await press("Switch to Local");
    await screen.findByRole("button", { name: "balance_of(address)" });
  });

  it("stays on the chosen network when a contract of the previous one arrives late", async () => {
    chains[OTHER] = { chainId: "chain-2", contracts: {} };
    render(<App />);
    await button(/^Network Local, connected/i);
    const release = hold(/contract_source/);
    await choose("con_vault", /^Open contract con_vault/);
    await connectTo(OTHER);
    await button(/^Network rpc\.example\.org, connected/i);
    await release();
    expect(await button(/^Network rpc\.example\.org, connected/i)).toBeTruthy();
  });

  it("ignores a late answer of the previous network", async () => {
    chains[OTHER] = { chainId: "chain-2", contracts: {} };
    const release = hold(/^http:\/\/127.*status/);
    render(<App />);
    await connectTo(OTHER);
    await button(/^Network rpc\.example\.org, connected/i);
    await release();
    expect(await button(/^Network rpc\.example\.org, connected/i)).toBeTruthy();
  });

  it("follows an endpoint that now serves another chain when a contract is opened from it", async () => {
    render(<App />);
    await button(/^Network Local, connected/i);
    chains[LOCAL].chainId = "chain-9";
    await choose("con_vault", /^Open contract con_vault/);
    await screen.findByText("Read-only, from chain-9");
    await screen.findByRole("button", { name: "balance_of(address)" });
  });

  it("keeps a chosen network, and otherwise takes the one of the site", async () => {
    chains[OTHER] = { chainId: "chain-2", contracts: {} };
    // Earlier versions saved the network of the site as if it had been chosen, and stayed there when the site moved on.
    localStorage.setItem("xian-ide-network-url", JSON.stringify(OTHER));
    render(<App />);
    await button(/^Network Local, connected/i);
    expect(Object.values({ ...localStorage })).not.toContain(JSON.stringify(LOCAL));

    await connectTo(OTHER);
    await button(/^Network rpc\.example\.org, connected/i);
    cleanup();
    render(<App />);
    await button(/^Network rpc\.example\.org, connected/i);

    await connectTo(LOCAL);
    await button(/^Network Local, connected/i);
    expect(Object.values({ ...localStorage })).not.toContain(JSON.stringify(LOCAL));
  });

  it("asks for a network when the endpoint does not answer, and tries again on request", async () => {
    const chain = chains[LOCAL];
    chains = {};
    await startToken();
    await press("Choose a network");
    await screen.findByText("This endpoint does not answer.");
    chains = { [LOCAL]: chain };
    await press("Reconnect");
    await screen.findByText("Connected to", { exact: false });
  });
});

describe("contracts in this browser", () => {
  const listed = () => within(screen.getByRole("navigation", { name: "Contracts" }))
    .getAllByRole("button", { name: /\.py$/ }).map(({ textContent }) => textContent).filter(Boolean);

  it("renames a draft and the name it deploys under", async () => {
    await startToken();
    fireEvent.keyDown(await button("token.py"), { key: "F2" });
    const input = screen.getByLabelText("Rename token.py");
    fireEvent.change(input, { target: { value: "gold" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await button("gold.py")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Name on the network").value).toBe("con_gold");
  });

  it("changes only the draft that is being edited", async () => {
    await startToken();
    const token = source().value;
    await choose("storage", /^Storage/);
    fireEvent.change(source(), { target: { value: "x = Variable()\n" } });
    await press("token.py");
    expect(source().value).toBe(token);
  });

  it("keeps one copy of a contract that is opened again unchanged", async () => {
    await openVault();
    const copies = () => screen.getAllByRole("button", { name: "Remove con_vault" });
    await press("Edit a copy");
    await choose("con_vault", /^Open contract con_vault/);
    await screen.findByText("Read-only, from chain-1");
    expect(copies()).toHaveLength(1);
    chains[LOCAL].contracts.con_vault = `${VAULT}\n`;
    await press("vault.py");
    await choose("con_vault", /^Open contract con_vault/);
    await screen.findByText("Read-only, from chain-1");
    expect(copies()).toHaveLength(2);
  });

  it("shows the neighbour of a removed contract, and leaves the open one alone", async () => {
    await startToken();
    await choose("storage", /^Storage/);
    await choose("blank", /^Blank/);
    const open = () => screen.getByRole("heading", { level: 1 }).textContent;
    const [first, second, last] = listed();
    await press(`Remove ${first}`);
    expect(open()).toBe(last);
    await press(`Remove ${last}`);
    expect(open()).toBe(second);
    await press(`Remove ${second}`);
    await screen.findByRole("heading", { name: /Write a contract/ });
  });

  it("brings a removed draft back where it was", async () => {
    await startToken();
    await choose("storage", /^Storage/);
    const before = listed();
    await press("Remove token.py");
    expect(listed()).not.toEqual(before);
    await press("Undo");
    expect(listed()).toEqual(before);
  });

  it("still has the drafts after a reload", async () => {
    await startToken();
    fireEvent.change(source(), { target: { value: "x = Variable()\n" } });
    cleanup();
    render(<App />);
    expect(source().value).toBe("x = Variable()\n");
  });

  it("moves a dragged draft", async () => {
    await startToken();
    await choose("storage", /^Storage/);
    const [first, second] = listed();
    const rows = screen.getAllByRole("listitem").filter((row) => row.className === "file");
    fireEvent.dragStart(rows[1], { dataTransfer: {} });
    fireEvent.dragOver(rows[0]);
    fireEvent.drop(rows[0]);
    expect(listed()).toEqual([second, first]);
  });
});

describe("finding the way around", () => {
  const shortcut = (key: string) => fireEvent.keyDown(window, { key, ctrlKey: true, metaKey: true, shiftKey: true });

  it("runs the command chosen with the arrow keys", async () => {
    render(<App />);
    openPalette();
    const input = await screen.findByRole("combobox");
    const selected = () => screen.getByRole("option", { selected: true }).textContent;
    const first = selected();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(selected()).not.toBe(first);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(selected()).toBe(first);
    fireEvent.change(input, { target: { value: "light theme" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("says when no command matches", async () => {
    render(<App />);
    openPalette();
    fireEvent.change(await screen.findByRole("combobox"), { target: { value: "no such thing!" } });
    expect(screen.queryByRole("option")).toBeNull();
    expect(screen.getByText(/^Nothing matches/)).toBeTruthy();
  });

  it("shows what the compiler found", async () => {
    await startToken();
    shortcut("L");
    await screen.findByText("token.py compiles without problems.");
    fireEvent.click(screen.getByRole("tab", { name: /^Problems/ }));
    expect(screen.queryByText("token.py compiles without problems.")).toBeNull();
  });

  it("deploys with the shortcut, but only a draft", async () => {
    installWallet();
    await openVault();
    await connectWallet();
    shortcut("D");
    await press("Edit a copy");
    await button(/^Deploy con_/);
    shortcut("D");
    await screen.findByText(/^Enter|required/i);
    expect(sent).toEqual([]);
  });

  it("moves between tabs with the arrow keys", async () => {
    await openVault();
    const [functions, state] = within(await screen.findByRole("tablist", { name: /contract/i })).getAllByRole("tab");
    functions.focus();
    fireEvent.keyDown(functions, { key: "ArrowRight" });
    expect(document.activeElement).toBe(state);
    fireEvent.keyDown(state, { key: "ArrowRight" });
    expect(document.activeElement).toBe(functions);
  });

  it("shows one part at a time on a phone", async () => {
    vi.stubGlobal("matchMedia", (query: string) => (
      { matches: query.includes("width"), addEventListener: () => {}, removeEventListener: () => {} }
    ));
    await startToken();
    const panel = () => screen.getByLabelText("Contract panel", { selector: "aside" });
    expect(panel().hasAttribute("inert")).toBe(true);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Views" })).getByRole("button", { name: "Deploy" }));
    expect(panel().hasAttribute("inert")).toBe(false);
  });

  it("forgets the account when the wallet is disconnected", async () => {
    installWallet();
    await startToken();
    await connectWallet();
    await button("Deploy con_token");
    await choose("disconnect", /^Disconnect wallet/);
    expect(await screen.findAllByRole("button", { name: "Connect wallet" })).toHaveLength(2);
    cleanup();
    render(<App />);
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Connect wallet" })).toHaveLength(2));
  });

  it("finds a node that starts after the page", async () => {
    const node = chains;
    chains = {};
    await startToken();
    await button("Choose a network");
    chains = node;
    await waitFor(() => expect(screen.queryByRole("button", { name: "Choose a network" })).toBeNull());
    await screen.findByRole("button", { name: /^Network Local, connected/ });
  });

  it("knows the account of a wallet that is already connected", async () => {
    installWallet([ACCOUNT], true);
    await startToken();
    await button("Deploy con_token");
  });

  it("follows a wallet that is locked and unlocked", async () => {
    installWallet([ACCOUNT], true);
    await startToken();
    await button("Deploy con_token");
    act(() => accountsChanged?.([]));
    expect(screen.getAllByRole("button", { name: "Connect wallet" })).toHaveLength(2);
    act(() => accountsChanged?.([ACCOUNT]));
    await button("Deploy con_token");
  });

  it("notices a wallet that arrives after the page", async () => {
    await startToken();
    installWallet([ACCOUNT], true);
    act(() => { window.dispatchEvent(new CustomEvent("xian#initialized", { detail: window.xianProviders?.[0] })); });
    await button("Deploy con_token");
  });

  it("returns to the start page and back to a contract", async () => {
    await startToken();
    await press("Xian IDE");
    await screen.findByRole("heading", { name: /Write a contract/ });
    await press("token.py");
    expect(source()).toBeTruthy();
  });
});

it("explains how to get a wallet when there is none", async () => {
  render(<App />);
  await connectWallet();
  await screen.findByText("No Xian wallet found in this browser.");
  expect(await button("Get the wallet")).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: /Activity/ }));
  expect(screen.getByText(/^Wallet: /)).toBeTruthy();
});
