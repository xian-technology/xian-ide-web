// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useContractFiles } from "./useContractFiles";

declare const jsdom: { window: Window };
const KEY = "xian-ide-files";

beforeEach(() => {
  vi.stubGlobal("localStorage", jsdom.window.localStorage);
  localStorage.clear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const saved = () => (JSON.parse(localStorage.getItem(KEY) ?? "[]") as { name: string; code: string }[]);
/** What the browser does in this tab after another one wrote. */
function otherTabWrites(files: unknown) {
  localStorage.setItem(KEY, JSON.stringify(files));
  window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue: JSON.stringify(files) }));
}

it("keeps a draft that another tab added", () => {
  const { result } = renderHook(() => useContractFiles());
  act(() => result.current.createDraft("mine.py", "a = 1"));
  const [mine] = saved();
  act(() => otherTabWrites([mine, { id: "f2", name: "theirs.py", code: "b = 1", fromChain: false }]));
  expect(result.current.files.map(({ name }) => name)).toEqual(["mine.py", "theirs.py"]);
  expect(result.current.activeFile?.name).toBe("mine.py");

  act(() => result.current.updateDraft(result.current.files[0].id, { code: "a = 2" }));
  expect(saved().map(({ code }) => code)).toEqual(["a = 2", "b = 1"]);
});

it("does not write back what another tab wrote", () => {
  renderHook(() => useContractFiles());
  const write = vi.spyOn(Object.getPrototypeOf(localStorage) as Storage, "setItem");
  const theirs = [{ id: "f2", name: "theirs.py", code: "b = 1", fromChain: false }];
  act(() => otherTabWrites(theirs));
  expect(write).toHaveBeenCalledTimes(1); // the other tab's own write
  write.mockRestore();
});
