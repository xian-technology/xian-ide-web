import { describe, expect, it } from "vitest";

import { LOCAL_RPC, networkName, originName } from "./network";

describe("naming the selected network", () => {
  it("uses the preset name, then the host", () => {
    expect(networkName(LOCAL_RPC)).toBe("Local");
    expect(networkName("https://rpc.example.org/path")).toBe("rpc.example.org");
    expect(networkName("http://10.0.0.5:26657")).toBe("10.0.0.5:26657");
    expect(networkName("not a url")).toBe("not a url");
  });
});

describe("telling two origins apart", () => {
  const local = { rpcUrl: LOCAL_RPC, chainId: "chain-1" };
  it("uses the chain ID unless both serve the same chain", () => {
    expect(originName(local, null)).toBe("chain-1");
    expect(originName(local, { rpcUrl: "https://rpc.example.org", chainId: "chain-2" })).toBe("chain-1");
    expect(originName(local, { rpcUrl: "https://rpc.example.org", chainId: "chain-1" })).toBe("Local");
  });
});
