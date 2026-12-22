import { describe, expect, it } from "vitest";

import { LOCAL_RPC, networkName } from "./network";

describe("naming the selected network", () => {
  it("uses the preset name, then the host", () => {
    expect(networkName(LOCAL_RPC)).toBe("Local");
    expect(networkName("https://rpc.example.org/path")).toBe("rpc.example.org");
    expect(networkName("http://10.0.0.5:26657")).toBe("10.0.0.5:26657");
    expect(networkName("not a url")).toBe("not a url");
  });
});
