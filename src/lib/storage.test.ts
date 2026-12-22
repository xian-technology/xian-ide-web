import { afterEach, describe, expect, it, vi } from "vitest";

import { readStored, writeStored } from "./storage";

function useStorage(entries: Record<string, string>) {
  const items = new Map(Object.entries(entries));
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
  });
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("browser storage", () => {
  it("returns what was written", () => {
    useStorage({});
    writeStored("files", [{ id: "a" }]);
    writeStored("url", "http://127.0.0.1:1");
    expect(readStored("files")).toEqual([{ id: "a" }]);
    expect(readStored("url")).toBe("http://127.0.0.1:1");
    expect(readStored("missing")).toBeNull();
  });

  it("reads the plain text that earlier versions stored", () => {
    useStorage({ url: "http://127.0.0.1:1", width: "260" });
    expect(readStored("url")).toBe("http://127.0.0.1:1");
    expect(readStored("width")).toBe(260);
  });

  it("carries on without storage", () => {
    const blocked = () => { throw new Error("blocked"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    expect(readStored("files")).toBeNull();
    expect(() => writeStored("files", [])).not.toThrow();
  });
});
