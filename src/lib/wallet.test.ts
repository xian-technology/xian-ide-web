import { afterEach, describe, expect, it, vi } from "vitest";

import { InMemoryXianProvider, type XianProviderRequest } from "@xian-tech/provider";
import { OUT_OF_CHI_MESSAGE } from "@xian-tech/web-kit";

import { executeContractCall } from "./deployment";
import { followSent, sendCall, UnansweredError, walletFailure, type SendCallResult } from "./wallet";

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
    request: vi.fn<(request: XianProviderRequest) => Promise<unknown>>(async ({ method }) => {
      if (method === "xian_chainId") return "xian-local";
      return method === "xian_getWalletInfo" ? { capabilities: { sendCall: true, expectedSender } } : outcome;
    }),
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
    expect(provider.request.mock.calls).toEqual([[{ method: "xian_chainId" }], [{ method: "xian_getWalletInfo" }]]);
  });

  it("does not ask for an approval the wallet must refuse, being on another network", async () => {
    const provider = installProvider(undefined, true);

    await expect(sendCall({
      chainId: "xian-elsewhere", expectedSender: EXPECTED_SENDER, contract: "currency", function: "transfer", kwargs: {},
    })).rejects.toThrow("Your wallet is on xian-local. Switch it to xian-elsewhere, or disconnect and connect it again.");
    expect(provider.request.mock.calls).toEqual([[{ method: "xian_chainId" }]]);
  });

  it("reports a transaction that is on-chain but failed", async () => {
    installProvider({
      status: "committed", submitted: true, admission: "accepted", finalized: true, txHash: "ab12",
      receipt: { success: false, txHash: "ab12", message: "AssertionError('Too late')" },
    }, true);

    await expect(sendCall({
      chainId: "xian-local", expectedSender: EXPECTED_SENDER, contract: "con_sale", function: "buy", kwargs: {},
    })).rejects.toThrow("Too late");
  });

  it("leaves the network to a wallet that does not tell its own", async () => {
    const provider = installProvider(undefined, true);
    const answer = provider.request.getMockImplementation()!;
    provider.request.mockImplementation(async (request) => {
      if (request.method === "xian_chainId") throw new Error("unsupported");
      return answer(request);
    });

    await expect(sendCall({
      chainId: "xian-elsewhere", expectedSender: EXPECTED_SENDER, contract: "currency", function: "transfer", kwargs: {},
    })).resolves.toMatchObject({ finalized: true });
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

  it.each([
    ["Failed to fetch", undefined],
    ["WalletConnect session is disconnected", 4900],
    ["Internal error", -32000],
  ])("does not say a call was refused when the wallet did not: %s", async (message, code) => {
    const provider = installProvider(undefined, true);
    const answer = provider.request.getMockImplementation()!;
    provider.request.mockImplementation(async (request) => {
      if (request.method === "xian_sendCall") throw Object.assign(new Error(message), { code });
      return answer(request);
    });
    const sent = sendCall({
      chainId: "xian-local", expectedSender: EXPECTED_SENDER, contract: "currency", function: "transfer", kwargs: {},
    });
    await expect(sent).rejects.toBeInstanceOf(UnansweredError);
    await expect(sent).rejects.toThrow(`may have been sent. Check before you send it again. The wallet reported: ${message}`);
  });

  it("takes an error that is only a text for no answer", async () => {
    const provider = installProvider(undefined, true);
    const answer = provider.request.getMockImplementation()!;
    provider.request.mockImplementation((request) => request.method === "xian_sendCall" ? Promise.reject("gone") : answer(request));
    await expect(sendCall({
      chainId: "xian-local", expectedSender: EXPECTED_SENDER, contract: "currency", function: "transfer", kwargs: {},
    })).rejects.toThrow("The wallet reported: gone");
  });

  it.each([
    ["user rejected the request", undefined, "You declined this in your wallet."],
    ["This transaction would fail: Too late.", undefined, "This transaction would fail: Too late."],
    ["WalletConnect cannot carry this call unchanged", undefined, "WalletConnect cannot carry this call unchanged"],
    ["Wallet account does not match the expected sender. Review the call and try again.", -32000, "Wallet account does not match the expected sender. Review the call and try again."],
    ["site is not connected to this wallet", 4100, "site is not connected to this wallet"],
    ["provider is connected to a different chain", 4901, "provider is connected to a different chain"],
  ])("knows that nothing was sent: %s (%s)", async (message, code, shown) => {
    const provider = installProvider(undefined, true);
    const answer = provider.request.getMockImplementation()!;
    provider.request.mockImplementation(async (request) => {
      if (request.method === "xian_sendCall") throw Object.assign(new Error(message), { code });
      return answer(request);
    });
    const sent = sendCall({
      chainId: "xian-local", expectedSender: EXPECTED_SENDER, contract: "currency", function: "transfer", kwargs: {},
    });
    await expect(sent).rejects.not.toBeInstanceOf(UnansweredError);
    await expect(sent).rejects.toHaveProperty("message", shown);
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

describe("wallet refusals in plain words", () => {
  it.each([
    ["user rejected the request", "You declined this in your wallet."],
    ["approval dismissed", "The wallet window was closed before you answered."],
    ["wallet is locked", "Your wallet is locked. Unlock it and try again."],
    ["a connect request from this site is already pending", "Your wallet is still waiting for an answer. Look for its open window."],
    ["too many requests from this site are already pending", "Your wallet is still waiting for an answer. Look for its open window."],
    ["wallet account or network changed after this request was reviewed", "The account or network in your wallet changed in the meantime. Try again."],
    ["TransactionException: Transaction sender's balance cannot cover the chi_supplied fee reservation", "The account has too little XIAN to pay the transaction fee."],
    ["AssertionError('Insufficient balance')", "AssertionError('Insufficient balance')"],
  ])("%s", (message, shown) => {
    expect(walletFailure(new Error(message)).message).toBe(shown);
  });

  it("keeps a reason that is not an error", () => {
    expect(walletFailure("offline").message).toBe("offline");
  });
});

describe("following a sent transaction", () => {
  const sent: SendCallResult = { status: "pending", submitted: true, admission: "accepted", finalized: false, txHash: "AB" };
  const receipt = { success: true } as SendCallResult["receipt"];

  it("shows it once more when the network confirms it", async () => {
    const show = vi.fn();
    await followSent({ getReceipt: async () => receipt }, sent, show);
    expect(show.mock.calls).toEqual([[sent], [{ ...sent, status: "committed", finalized: true, receipt }]]);
  });

  it("leaves it as sent while the network does not confirm it", async () => {
    const show = vi.fn();
    await followSent({ getReceipt: async () => null }, sent, show);
    expect(show.mock.calls).toEqual([[sent]]);
  });

  it("does not look for one the wallet already saw confirmed", async () => {
    const getReceipt = vi.fn(async () => receipt);
    const committed: SendCallResult = { ...sent, status: "committed", finalized: true, receipt };
    const show = vi.fn();
    await followSent({ getReceipt }, committed, show);
    expect(show.mock.calls).toEqual([[committed]]);
    expect(getReceipt).not.toHaveBeenCalled();
  });
});
