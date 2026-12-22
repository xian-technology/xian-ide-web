import { describe, expect, it } from "vitest";

import { moveFile, restoreContractFiles, type ContractFile } from "./contract-files";
import { sameChainOrigin } from "./network";

const origin = { rpcUrl: "http://127.0.0.1:4261", chainId: "first" };
const file = { id: "file-id", name: "con_example", code: "# Source" };

describe("restoring IDE files", () => {
  it("retains the snapshot source, chain and normalized endpoint", () => {
    expect(restoreContractFiles([{ ...file, fromChain: true, origin: { ...origin, rpcUrl: ` ${origin.rpcUrl}/ ` } }]))
      .toEqual([{ ...file, fromChain: true, origin }]);
  });

  it.each([undefined, null, 1, {}, { ...origin, rpcUrl: " /" }, { ...origin, chainId: " " }])(
    "preserves source without assigning incomplete provenance (%j)",
    (missingOrigin) => {
      expect(restoreContractFiles([{ ...file, fromChain: true, origin: missingOrigin }]))
        .toEqual([{ ...file, fromChain: true, origin: null }]);
    },
  );

  it("preserves explicit drafts and infers the kind only for older entries", () => {
    const draft = { ...file, name: "draft.s.py" };
    expect(restoreContractFiles([null, {}, file, { ...file, fromChain: false }, draft])).toEqual([
      { ...file, fromChain: true, origin: null },
      { ...file, fromChain: false },
      { ...draft, fromChain: false },
    ]);
  });

  it("restores a draft's deployment name independently of its filename", () => {
    const draft = { ...file, name: "token.py", fromChain: false };
    expect(restoreContractFiles([
      { ...draft, deploymentName: "con_custom_token" },
      { ...draft, deploymentName: "" },
      { ...draft, deploymentName: 123 },
      { ...file, fromChain: true, origin, deploymentName: "ignored" },
    ])).toEqual([
      { ...draft, deploymentName: "con_custom_token" },
      { ...draft, deploymentName: "" },
      draft,
      { ...file, fromChain: true, origin },
    ]);
  });
});

describe("matching a snapshot to the selected network", () => {
  it.each([
    [origin, { ...origin }, true],
    [origin, { ...origin, rpcUrl: "http://127.0.0.1:4262" }, false],
    [origin, { ...origin, chainId: "second" }, false],
    [null, origin, false],
    [origin, null, false],
    [null, null, false],
  ])("matches both the chain and the endpoint", (snapshot, selection, expected) => {
    expect(sameChainOrigin(snapshot, selection)).toBe(expected);
  });
});

describe("moving a file", () => {
  const files = ["a", "b", "c"].map((id): ContractFile => ({ id, name: `${id}.py`, code: "", fromChain: false }));
  const order = (...move: [string, string, "before" | "after"]) => moveFile(files, ...move).map(({ id }) => id).join("");

  it("puts it next to the one it was dropped on", () => {
    expect(order("a", "b", "after")).toBe("bac");
    expect(order("a", "c", "before")).toBe("bac");
    expect(order("a", "c", "after")).toBe("bca");
    expect(order("c", "a", "before")).toBe("cab");
    expect(order("c", "a", "after")).toBe("acb");
  });

  it("changes nothing for a file that is not listed", () => {
    expect(order("x", "a", "before")).toBe("abc");
    expect(order("a", "x", "after")).toBe("abc");
  });
});
