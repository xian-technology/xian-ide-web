import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { IDE } from "../hooks/useIDE";
import { checkContract } from "../lib/contract-check";
import type { ChainContractFile, ContractFile } from "../lib/contract-files";
import { EMPTY_FORM } from "../lib/deployment";
import { ContractPanel } from "./ContractPanel";
import { DeployPanel } from "./DeployPanel";

const ACCOUNT = "ab".repeat(32);
const origin = { rpcUrl: "http://127.0.0.1:26657", chainId: "chain-1" };
const code = "rate = Variable()\n\n@construct\ndef seed(start: decimal, open: bool = True):\n    rate.set(start)\n\n@export\ndef read(scale: int):\n    return rate.get()\n";
const draft: ContractFile = { id: "d", name: "vault.py", code, fromChain: false };
const snapshot: ChainContractFile = { id: "s", name: "con_vault", code, fromChain: true, origin };
const check = checkContract("vault", code);
const nothing = () => {};

function ideWith(state: Partial<IDE>): IDE {
  return {
    check, methods: check.methods, networkStatus: "online", networkOrigin: origin, networkUrl: origin.rpcUrl,
    walletAccount: ACCOUNT, deployments: {}, calls: {}, busy: false, explorer: { file: null, result: null }, ...state,
  } as IDE;
}

/** The text a person would read, one space between elements. */
const read = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const deployPanel = (state: Partial<IDE> = {}, form = EMPTY_FORM) => renderToStaticMarkup(
  <DeployPanel ide={ideWith(state)} file={draft} form={form} formRef={{ current: null }} onFormChange={nothing}
    onShowProblems={nothing} onChooseNetwork={nothing} onConnectWallet={nothing} onOpenDeployed={nothing} onShowFunction={nothing} />,
);
const contractPanel = (state: Partial<IDE>, file = snapshot) => renderToStaticMarkup(
  <ContractPanel ide={ideWith(state)} file={file} inputs={{}} onInputsChange={nothing} onConnectWallet={nothing} onShowFunction={nothing} />,
);
const submitLabel = (markup: string) => read(/<button type="submit".*?<\/button>/.exec(markup)?.[0] ?? "").trim();

describe("deploying a draft", () => {
  it("shows the name, arguments, network and account the deployment will use", () => {
    const text = read(deployPanel());
    for (const part of ["start decimal", "open bool", "Default: True", "chain-1", "ababab…abab", "read (scale)"]) {
      expect(text).toContain(part);
    }
    expect(submitLabel(deployPanel())).toBe("Deploy con_vault");
  });

  it("names the step that is missing", () => {
    expect(submitLabel(deployPanel({ walletAccount: null }))).toBe("Connect wallet");
    expect(submitLabel(deployPanel({ networkStatus: "offline", networkOrigin: null }))).toBe("Choose a network");
  });

  it("keeps the arguments in place while the code is being edited", () => {
    const broken = checkContract("vault", `${code}\ndef`);
    const markup = deployPanel({ check: broken });
    expect(submitLabel(markup)).toBe("Show the problem");
    expect(read(markup)).toContain("start decimal");
    expect(markup.match(/data-decimal/g)).toHaveLength(1);
  });

  it("puts an argument error next to its field", () => {
    expect(deployPanel({}, { values: {}, errors: { start: "Enter a value." } }))
      .toContain('<span class="field-error" id="constructor-start-error" role="alert">Enter a value.</span>');
  });

  it("offers to open what was deployed, on the network where it was deployed", () => {
    const deployments = { d: { status: "deployed" as const, name: "con_vault", txHash: "F".repeat(64), origin } };
    expect(submitLabel(deployPanel({ deployments }))).toBe("Open con_vault");
    expect(read(deployPanel({ deployments }))).toContain("con_vault is on-chain");
    expect(submitLabel(deployPanel({ deployments, networkOrigin: { ...origin, chainId: "chain-2" } }))).toBe("Deploy con_vault");
  });

  it("explains a failure", () => {
    const deployments = { d: { status: "failed" as const, name: "con_vault", message: "The request was rejected." } };
    expect(read(deployPanel({ deployments }))).toContain("con_vault was not deployed The request was rejected.");
    expect(submitLabel(deployPanel({ deployments }))).toBe("Deploy con_vault");
  });
});

describe("using a deployed contract", () => {
  const data = { methods: [{ name: "read", arguments: [{ name: "scale", type: "int" }] }], variables: ["rate"], hashes: [] };
  const explorer: IDE["explorer"] = { file: snapshot, result: { ok: true, value: data } };

  it("offers simulation and signing for each function", () => {
    const text = read(contractPanel({ explorer }));
    for (const part of ["Functions 1", "State 1", "read (scale)", "Simulate", "Send transaction"]) expect(text).toContain(part);
  });

  it("asks for a wallet instead of offering calls that cannot run", () => {
    const text = read(contractPanel({ explorer, walletAccount: null }));
    expect(text).toContain("Connect wallet to call");
    expect(text).not.toContain("Send transaction");
  });

  it("shows the outcome under the function", () => {
    const simulated: IDE["calls"] = {
      "s.read": { state: { status: "simulated", chi: 1184, value: "1250.75" }, simulation: { account: ACCOUNT, fields: undefined } }
    };
    expect(read(contractPanel({ explorer, calls: simulated }))).toMatch(/Would succeed 1,184 chi Returns 1250.75/);
    const refused: IDE["calls"] = {
      "s.read": { state: { status: "failed", reason: "not-executed", message: "Rejected in the wallet." }, simulation: null }
    };
    expect(read(contractPanel({ explorer, calls: refused }))).toContain("Not executed Rejected in the wallet.");
  });

  it("explains why a snapshot of another network cannot be called", () => {
    const elsewhere = { rpcUrl: "https://rpc.example.org", chainId: "chain-2" };
    const text = read(contractPanel({ networkUrl: elsewhere.rpcUrl, networkOrigin: elsewhere }));
    for (const part of ["Opened from chain-1", "Switch to Local", "Open on chain-2"]) expect(text).toContain(part);
    expect(read(contractPanel({}, { ...snapshot, origin: null }))).toContain("Opened from an unknown network");
    const down = read(contractPanel({ networkOrigin: null, networkStatus: "offline" }));
    expect(down).toContain("connect to its network. Try again");
    const reset = read(contractPanel({ networkOrigin: { ...origin, chainId: "chain-2" } }));
    expect(reset).not.toContain("Try again");
    const mirror = { rpcUrl: "https://rpc.example.org", chainId: "chain-1" };
    const sameChain = read(contractPanel({ networkUrl: mirror.rpcUrl, networkOrigin: mirror }));
    for (const part of ["Opened from Local", "Switch to Local", "Open on rpc.example.org"]) expect(sameChain).toContain(part);
  });

  it("offers another try when the contract cannot be read", () => {
    const text = read(contractPanel({ explorer: { file: snapshot, result: { ok: false, message: "Timed out" } } }));
    expect(text).toContain("The contract could not be read Timed out Try again");
  });
});
