import { describe, expect, it } from "vitest";

import { checkContract } from "./contract-check";
import { nextDeployStep, type DeployFacts } from "./next-step";

const ready: DeployFacts = {
  check: checkContract("ok", "@export\ndef a():\n    return 1\n"),
  name: "con_ok",
  networkStatus: "online",
  walletAccount: "ab".repeat(32),
  deployedName: null,
};
const broken = checkContract("broken", "@export\ndef a():\n    y = \n");

describe("the next step towards a deployment", () => {
  it.each<[string, Partial<DeployFacts>, ReturnType<typeof nextDeployStep>]>([
    ["waits for the first check", { check: null }, { kind: "checking" }],
    ["asks for the errors to be fixed", { check: broken }, { kind: "fix-problems", count: 1 }],
    ["asks for a valid name", { name: "token" }, { kind: "fix-name" }],
    ["waits for the network", { networkStatus: "connecting" }, { kind: "connecting" }],
    ["asks for a reachable network", { networkStatus: "offline" }, { kind: "choose-network" }],
    ["asks for a wallet", { walletAccount: null }, { kind: "connect-wallet" }],
    ["deploys when nothing is missing", {}, { kind: "deploy" }],
    ["opens the contract once its name is taken by this draft", { deployedName: "con_ok" }, { kind: "open" }],
    ["opens it without a wallet too", { deployedName: "con_ok", walletAccount: null }, { kind: "open" }],
    ["deploys another copy under a new name", { deployedName: "con_old" }, { kind: "deploy" }],
  ])("%s", (_title, facts, expected) => {
    expect(nextDeployStep({ ...ready, ...facts })).toEqual(expected);
  });

  it("asks for what can be fixed without a wallet or network first", () => {
    expect(nextDeployStep({ check: broken, name: "", networkStatus: "offline", walletAccount: null, deployedName: "" }))
      .toEqual({ kind: "fix-problems", count: 1 });
  });

  it("does not count warnings as problems to fix", () => {
    const warning = { severity: "warning" as const, code: "w", message: "m", line: 1, col: 1, endLine: 1, endCol: 1 };
    expect(nextDeployStep({ ...ready, check: { ...ready.check!, diagnostics: [warning] } })).toEqual({ kind: "deploy" });
    expect(nextDeployStep({ ...ready, check: { methods: null, diagnostics: [warning, ...broken.diagnostics] } }))
      .toEqual({ kind: "fix-problems", count: 1 });
  });
});
