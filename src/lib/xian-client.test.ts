import { afterEach, describe, expect, it, vi } from "vitest";

import { XianClient } from "@xian-tech/client";

import { executeContractCall } from "./deployment";
import { IdeRpc } from "./xian-client";

const firstUrl = "http://127.0.0.1:4261";
const secondUrl = "http://127.0.0.1:4262";
const rpc = new IdeRpc(firstUrl);

describe("contract explorer call targets", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("exposes only exported methods, using the node's compiled contract", async () => {
    const exported = { name: "lookup", arguments: [{ name: "account", type: "str" }] };
    vi.spyOn(XianClient.prototype, "getContractMethods").mockResolvedValue([
      { name: "seed", arguments: [] },
      exported,
      { name: "helper", arguments: [] },
    ]);
    vi.spyOn(XianClient.prototype, "getContractIr").mockResolvedValue(JSON.stringify({
      functions: [
        { name: "seed", visibility: "construct" },
        { name: "lookup", visibility: "export" },
        { name: "helper", visibility: "private" },
      ],
    }));

    await expect(rpc.getContractMethods("con_example")).resolves.toEqual([exported]);
  });

  it("lists no call targets when the contract has no compiled IR", async () => {
    vi.spyOn(XianClient.prototype, "getContractMethods").mockResolvedValue([
      { name: "helper", arguments: [] },
    ]);
    vi.spyOn(XianClient.prototype, "getContractIr").mockResolvedValue(null);

    await expect(rpc.getContractMethods("con_example")).resolves.toEqual([]);
  });
});

describe("signing chain id", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the network the selected node reports", async () => {
    vi.spyOn(XianClient.prototype, "getStatus").mockResolvedValue({
      result: { node_info: { network: "xian-local-1" } }
    } as Awaited<ReturnType<XianClient["getStatus"]>>);
    await expect(rpc.requireChainId()).resolves.toBe("xian-local-1");
  });

  it("rejects a node reporting a different chain than the open contract", async () => {
    vi.spyOn(XianClient.prototype, "getStatus").mockResolvedValue({
      result: { node_info: { network: "second" } },
    });
    await expect(rpc.requireChainId("first")).rejects.toThrow("Reopen the contract on this network");
  });

  it.each([
    ["no node info", { result: {} }],
    ["a non-string network", { result: { node_info: { network: 7 } } }],
    ["a blank network", { result: { node_info: { network: " " } } }],
    ["no result", { result: null }],
  ])("refuses to pin a chain when the node reports %s", async (_label, status) => {
    vi.spyOn(XianClient.prototype, "getStatus").mockResolvedValue(
      status as Awaited<ReturnType<XianClient["getStatus"]>>,
    );
    await expect(rpc.requireChainId()).rejects.toThrow("did not report a chain id");
  });

  it("keeps the chain id and estimate on one RPC during another connection", async () => {
    const firstStatus = Promise.withResolvers<Awaited<ReturnType<XianClient["getStatus"]>>>();
    vi.spyOn(XianClient.prototype, "getStatus").mockImplementation(async function (this: XianClient) {
      return this.rpcUrl === firstUrl ? firstStatus.promise : { result: { node_info: { network: "second" } } };
    });
    vi.spyOn(XianClient.prototype, "simulate").mockImplementation(async function (this: XianClient) {
      return { status: 0, chi_used: this.rpcUrl === firstUrl ? 100 : 200 };
    });
    const sendCall = vi.fn(async () => ({ txHash: "abc123" }));

    const pending = executeContractCall({
      rpc,
      sender: "alice",
      contract: "con_example",
      function: "get",
      kwargs: {},
      sendCall,
    });
    await expect(new IdeRpc(secondUrl).requireChainId()).resolves.toBe("second");
    firstStatus.resolve({ result: { node_info: { network: "first" } } });

    await expect(pending).resolves.toEqual({ txHash: "abc123" });
    expect(sendCall).toHaveBeenCalledWith({
      chainId: "first", expectedSender: "alice", contract: "con_example", function: "get", kwargs: {}, chi: 102
    });
  });
});
