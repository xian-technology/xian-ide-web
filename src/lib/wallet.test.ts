import { afterEach, describe, expect, it, vi } from "vitest";

import { InMemoryXianProvider, type XianProviderRequest } from "@xian-tech/provider";
import { OUT_OF_CHI_MESSAGE } from "@xian-tech/web-kit";

import { executeContractCall } from "./deployment";
import { sendCall } from "./wallet";

const EXPECTED_SENDER = "a".repeat(64);

type MockWindow = Window & {
  xian?: {
    providers?: Array<{
      metadata: Record<string, unknown>;
      provider: {
        request: ReturnType<typeof vi.fn>;
        on: ReturnType<typeof vi.fn>;
        removeListener: ReturnType<typeof vi.fn>;
      };
    }>;
  };
  xianProviders?: Array<{
    metadata: Record<string, unknown>;
    provider: {
      request: ReturnType<typeof vi.fn>;
      on: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
  }>;
};

function installProvider(
  outcome: Record<string, unknown> = {
    submitted: true, admission: "accepted", finalized: true, receipt: { success: true }
  },
  expectedSender?: boolean
) {
  const provider = {
    request: vi.fn<(request: XianProviderRequest) => Promise<unknown>>(async ({ method }) => method === "xian_getWalletInfo"
      ? { capabilities: { sendCall: true, expectedSender } }
      : outcome),
    on: vi.fn(),
    removeListener: vi.fn(),
  };
  const record = {
    metadata: { id: "test-wallet", name: "Test Wallet" },
    provider,
  };
  (globalThis as { window?: MockWindow }).window = {
    xian: { providers: [record] },
    xianProviders: [record],
  } as MockWindow;
  return provider;
}

describe("wallet sendCall bridge", () => {
  afterEach(() => {
    delete (globalThis as { window?: Window }).window;
  });

  it("does not submit a sender-bound call through an older wallet", async () => {
    const provider = installProvider(undefined, false);

    await expect(sendCall({
      chainId: "xian-local",
      expectedSender: EXPECTED_SENDER,
      contract: "currency",
      function: "transfer",
      kwargs: { amount: 1, to: "bob" },
    })).rejects.toThrow(/sender binding/);
    expect(provider.request.mock.calls).toEqual([[{ method: "xian_getWalletInfo" }]]);
  });

  it("stops execution when the selected account changes during simulation", async () => {
    let activeSender = EXPECTED_SENDER;
    const client = {
      getChainId: vi.fn(async () => "xian-local"),
      buildTx: vi.fn(),
      signTx: vi.fn(),
      broadcastTx: vi.fn()
    };
    const wallet = new InMemoryXianProvider({
      client,
      signer: { getAddress: () => activeSender, signMessage: vi.fn() }
    });
    const browser = installProvider();
    browser.request.mockImplementation((request) => wallet.request(request));
    await wallet.request({ method: "xian_requestAccounts" });
    const simulate = vi.fn(async () => {
      activeSender = "b".repeat(64);
      return { success: true, chiUsed: 500 };
    });

    await expect(executeContractCall({
      rpc: { requireChainId: client.getChainId, simulate },
      sender: EXPECTED_SENDER, contract: "currency", function: "transfer", kwargs: {}, sendCall,
    })).rejects.toThrow("expected sender");
    expect(simulate).toHaveBeenCalledWith(expect.objectContaining({ sender: EXPECTED_SENDER }));
    expect(client.signTx).not.toHaveBeenCalled();
    expect(client.broadcastTx).not.toHaveBeenCalled();
  });

  it("omits chiSupplied so the wallet/client can estimate deployment chi", async () => {
    const provider = installProvider(undefined, true);

    await sendCall({
      chainId: "xian-local",
      expectedSender: EXPECTED_SENDER,
      contract: "submission",
      function: "submit_contract",
      kwargs: { name: "con_counter", code: "counter = Variable()\n" },
    });

    expect(provider.request).toHaveBeenCalledWith({
      method: "xian_sendCall",
      params: [
        {
          intent: {
            chainId: "xian-local",
            expectedSender: EXPECTED_SENDER,
            contract: "submission",
            function: "submit_contract",
            kwargs: { name: "con_counter", code: "counter = Variable()\n" },
          },
          mode: "checktx",
          waitForTx: true,
        },
      ],
    });
  });

  it("passes explicit chi when the caller supplies one", async () => {
    const provider = installProvider(undefined, true);

    await sendCall({
      chainId: "xian-local",
      expectedSender: EXPECTED_SENDER,
      contract: "currency",
      function: "transfer",
      kwargs: { amount: 1, to: "bob" },
      chi: 50_000,
    });

    expect(provider.request).toHaveBeenCalledWith({
      method: "xian_sendCall",
      params: [
        {
          intent: {
            chainId: "xian-local",
            expectedSender: EXPECTED_SENDER,
            contract: "currency",
            function: "transfer",
            kwargs: { amount: 1, to: "bob" },
            chiSupplied: 50_000,
          },
          mode: "checktx",
          waitForTx: true,
        },
      ],
    });
  });

  it.each([
    ["fails on-chain", { submitted: true, admission: "accepted", finalized: true,
      receipt: { success: false, message: "AssertionError: Insufficient funds" } },
      "Insufficient funds"],
    ["is rejected by CheckTx", { submitted: true, admission: "rejected", finalized: false,
      message: "Invalid nonce" }, "Invalid nonce"],
    ["is refused by a full mempool", { submitted: false, admission: "unknown", finalized: false,
      message: "Mempool full" }, "Mempool full"],
    ["has no execution receipt", { submitted: true, admission: "accepted", finalized: true },
      "execution receipt was unavailable"],
    ["runs out of chi after the state changed", { submitted: true, admission: "accepted", finalized: true,
      receipt: { success: false, message: "'Out of chi.'" } },
      OUT_OF_CHI_MESSAGE],
  ])("rejects a call that %s", async (_label, outcome, message) => {
    installProvider(outcome, true);
    await expect(sendCall({
      chainId: "xian-local",
      expectedSender: EXPECTED_SENDER,
      contract: "currency",
      function: "transfer",
      kwargs: { amount: 1, to: "bob" },
    })).rejects.toThrow(message);
  });

  it("refuses to send when no wallet extension is injected", async () => {
    (globalThis as { window?: MockWindow }).window = {} as MockWindow;
    await expect(sendCall({
      chainId: "xian-local",
      expectedSender: EXPECTED_SENDER,
      contract: "currency",
      function: "transfer",
      kwargs: { amount: 1, to: "bob" },
    })).rejects.toThrow("wallet extension not detected");
  });
});
