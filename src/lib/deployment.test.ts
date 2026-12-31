import { describe, expect, it, vi } from "vitest";

import { deploymentArguments, deploymentConstructor, deployContractSource, executeContractCall } from "./deployment";
import type { SimulateCall, WalletSendCall } from "./deployment";

const COUNTER_SOURCE = `
counter = Variable()


@construct
def seed():
    counter.set(0)


@export
def get():
    return counter.get()
`;

describe("contract deployment", () => {
  it("uses the compiled constructor for validation and sends exact V2 values", async () => {
    const source = `
stored = Variable()

@construct
def seed(start: int, rate: decimal, enabled: bool = True):
    stored.set((start, rate, enabled))

@export
def get():
    return stored.get()
`;
    const method = deploymentConstructor("con_exact", source);
    if (!method) throw new Error("Missing compiled constructor");
    expect(deploymentArguments(method, { start: "1.5" })).toEqual({
      ok: false, errors: { start: expect.any(String), rate: "Enter a value." },
    });
    const result = deploymentArguments(method, {
      start: "9007199254740993", rate: "0.000000000000000000000000000001",
    });
    if (!result.ok) throw new Error("Expected valid constructor arguments");
    const sendCall = vi.fn<WalletSendCall>(async () => ({}));
    await deployContractSource({
      chainId: "xian-local", expectedSender: "alice", name: "con_exact", source,
      constructorArgs: result.args, sendCall,
    });
    expect(sendCall.mock.calls[0]?.[0].kwargs).toEqual({
      name: "con_exact", code: source, constructor_args: {
        start: { __big_int__: "9007199254740993" },
        rate: { __fixed__: "0.000000000000000000000000000001" },
      },
    });
  });

  it("submits source through the wallet provider", async () => {
    const sendCall = vi.fn<WalletSendCall>(async () => ({ txHash: "abc123" }));

    const result = await deployContractSource({
      chainId: "xian-local",
      expectedSender: "alice",
      name: "con_counter",
      source: COUNTER_SOURCE,
      sendCall,
    });

    expect(result).toEqual({ txHash: "abc123" });
    expect(sendCall).toHaveBeenCalledOnce();
    const payload = sendCall.mock.calls[0]?.[0];
    expect(payload).toBeDefined();
    if (!payload) return;
    expect(payload.chainId).toBe("xian-local");
    expect(payload.expectedSender).toBe("alice");
    expect(payload.contract).toBe("submission");
    expect(payload.function).toBe("submit_contract");
    expect(payload.chi).toBeUndefined();
    expect(payload.kwargs.name).toBe("con_counter");
    expect(payload.kwargs.code).toBe(COUNTER_SOURCE);
    expect(payload.kwargs.deployment_artifacts).toBeUndefined();
  });

  it("passes constructor arguments only when there are some", async () => {
    const sendCall = vi.fn<WalletSendCall>(async () => ({}));
    const deploy = (constructorArgs?: Record<string, unknown>) =>
      deployContractSource({ chainId: "xian-local", expectedSender: "alice", name: "con_counter", source: COUNTER_SOURCE, sendCall, constructorArgs });

    await deploy({ start: 5 });
    await deploy({});
    await deploy();

    expect(sendCall.mock.calls.map(([payload]) => payload.kwargs.constructor_args)).toEqual([
      { start: 5 },
      undefined,
      undefined,
    ]);
  });

  it.each(["", undefined])("refuses to deploy empty source (%j)", async (source) => {
    const sendCall = vi.fn<WalletSendCall>(async () => ({}));
    await expect(deployContractSource({
      chainId: "xian-local",
      expectedSender: "alice",
      name: "con_counter",
      source: source as unknown as string,
      sendCall,
    })).rejects.toThrow("contract source must be a non-empty string");
    expect(sendCall).not.toHaveBeenCalled();
  });
});

describe("contract execution", () => {
  const call = { sender: "alice", contract: "con_counter", function: "increment", kwargs: { by: 2 } };

  const rpc = (simulate: SimulateCall) => ({ requireChainId: async () => "xian-local", simulate });

  it("does not ask the wallet to sign after the snapshot's RPC changed chains", async () => {
    const requireChainId = vi.fn<(expectedChainId?: string) => Promise<string>>()
      .mockResolvedValueOnce("xian-local")
      .mockRejectedValueOnce(new Error("Reopen the contract on this network"));
    const simulate = vi.fn<SimulateCall>(async () => ({ success: true, chiUsed: 1_000 }));
    const sendCall = vi.fn<WalletSendCall>();

    await expect(executeContractCall({
      ...call,
      expectedChainId: "xian-local",
      rpc: { requireChainId, simulate },
      sendCall,
    })).rejects.toThrow("Reopen the contract on this network");
    expect(requireChainId.mock.calls).toEqual([["xian-local"], ["xian-local"]]);
    expect(simulate).toHaveBeenCalledOnce();
    expect(sendCall).not.toHaveBeenCalled();
  });

  it("supplies the simulated cost plus the 2-chi margin", async () => {
    const simulate = vi.fn<SimulateCall>(async () => ({ success: true, chiUsed: 1_000 }));
    const sendCall = vi.fn<WalletSendCall>(async () => ({ txHash: "abc123" }));

    const result = await executeContractCall({ ...call, rpc: rpc(simulate), sendCall });

    expect(result).toEqual({ txHash: "abc123" });
    expect(simulate).toHaveBeenCalledWith({ sender: "alice", contract: "con_counter", function: "increment", kwargs: { by: 2 } });
    expect(sendCall).toHaveBeenCalledWith({ chainId: "xian-local", expectedSender: "alice", contract: "con_counter", function: "increment", kwargs: { by: 2 }, chi: 1_002 });
  });

  it.each([
    ["con_council", "vote", 1_250],
    ["validators", "vote", 2_900],
    ["validators", "claim_unbond", 1_120],
  ] as const)("supplies the SDK margin for %s.%s", async (contract, method, chi) => {
    const simulate = vi.fn<SimulateCall>(async () => ({ success: true, chiUsed: 1_000 }));
    const sendCall = vi.fn<WalletSendCall>();
    await executeContractCall({ ...call, contract, function: method, rpc: rpc(simulate), sendCall });
    expect(sendCall.mock.calls[0]?.[0].chi).toBe(chi);
  });

  it("refuses a call whose simulated cost exceeds the transaction cap", async () => {
    const simulate = vi.fn<SimulateCall>(async () => ({ success: true, chiUsed: 200_001 }));
    const sendCall = vi.fn<WalletSendCall>(async () => ({}));

    await expect(executeContractCall({ ...call, rpc: rpc(simulate), sendCall })).rejects.toThrow(/exceeds the per-transaction limit/);
    expect(sendCall).not.toHaveBeenCalled();
  });

  it("keeps an explicit chi budget and skips simulation", async () => {
    const simulate = vi.fn<SimulateCall>(async () => ({ success: true, chiUsed: 1_000 }));
    const sendCall = vi.fn<WalletSendCall>(async () => ({}));

    await executeContractCall({ ...call, chi: 7_000, rpc: rpc(simulate), sendCall });

    expect(simulate).not.toHaveBeenCalled();
    expect(sendCall.mock.calls[0]?.[0].chi).toBe(7_000);
  });

  it("does not reach the wallet when simulation fails", async () => {
    const simulate = vi.fn<SimulateCall>(async () => ({ success: false, chiUsed: 0, error: "AssertionError: nope" }));
    const sendCall = vi.fn<WalletSendCall>(async () => ({}));

    await expect(executeContractCall({ ...call, rpc: rpc(simulate), sendCall })).rejects.toThrow("Simulation failed: AssertionError: nope");
    expect(sendCall).not.toHaveBeenCalled();
  });

  it.each([undefined, ""])("names a simulation failure without an error text (%j)", async (error) => {
    const simulate = vi.fn<SimulateCall>(async () => ({ success: false, chiUsed: 0, error }));
    const sendCall = vi.fn<WalletSendCall>(async () => ({}));

    await expect(executeContractCall({ ...call, rpc: rpc(simulate), sendCall })).rejects.toThrow("Simulation failed: Unknown error");
  });
});
