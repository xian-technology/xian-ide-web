// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useExclusive } from "./useExclusive";

it("starts one signing action at a time, and the next one after it ended", async () => {
  const { result } = renderHook(useExclusive);
  let reject = () => {};
  const first = vi.fn(() => new Promise<void>((_, fail) => { reject = () => fail(new Error("rejected")); }));
  const second = vi.fn(async () => {});
  let running!: Promise<unknown>;

  act(() => {
    running = result.current.exclusively(first).catch(() => {});
    void result.current.exclusively(second);
  });
  expect(result.current.busy).toBe(true);
  expect(second).not.toHaveBeenCalled();

  await act(async () => { reject(); await running; });
  expect(result.current.busy).toBe(false);
  await act(() => result.current.exclusively(second));
  expect(second).toHaveBeenCalledOnce();
});
