// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";

import { useLatest } from "./useLatest";

it("shows an attempt until a newer one reports, and never the older one again", () => {
  const { result } = renderHook(() => useLatest<string>());
  const [, attempt] = result.current;
  const first = attempt("a");
  const second = attempt("a");
  const other = attempt("b");
  act(() => first("sent"));
  act(() => other("untouched"));
  expect(result.current[0]).toEqual({ a: "sent", b: "untouched" });
  act(() => first("confirming"));
  expect(result.current[0].a).toBe("confirming");
  act(() => second("running"));
  act(() => first("confirmed"));
  expect(result.current[0]).toEqual({ a: "running", b: "untouched" });
  act(() => second("done"));
  expect(result.current[0].a).toBe("done");
});
