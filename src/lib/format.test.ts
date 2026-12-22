import { expect, it } from "vitest";

import { shortId } from "./format";

it("shortens an id to its first six and last four characters", () => {
  expect(shortId("0123456789abcdef")).toBe("012345…cdef");
});
