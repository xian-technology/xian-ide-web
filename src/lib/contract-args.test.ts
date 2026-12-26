import { describe, expect, it } from "vitest";
import {
  buildMethodKwargs,
  displayValue,
  methodArgInput,
  methodArgsKey,
  parseArg,
  readableValue,
  withMethodArgInput,
} from "./contract-args";

describe("V2 call arguments", () => {
  it("preserves decimals and wide integers for wallet requests and simulations", () => {
    const decimal = "9007199254740993.000000000000000000000000000001";
    const big = "9007199254740993";
    expect(parseArg(decimal, "decimal", "price")).toEqual({ ok: true, value: { __fixed__: decimal } });
    expect(parseArg(big, "int", "shares")).toEqual({ ok: true, value: { __big_int__: big } });
    expect(parseArg(`{"pair":[${big},${decimal},1.0000000000000001]}`, "dict", "data"))
      .toEqual({ ok: true, value: { pair: [{ __big_int__: big }, { __fixed__: decimal }, { __fixed__: "1.0000000000000001" }] } });
    expect(displayValue({ balance: BigInt(big) })).toContain(big);
  });

  it("reports malformed and out-of-range numbers before submission", () => {
    for (const [value, type] of [["1e-31", "decimal"], ["1.2", "int"], ["1e-31", "Any"], ["{", "dict"], ["123", "list"], ["1.25", "dict"], [(2n ** 512n).toString(), "int"]]) {
      expect(parseArg(value, type, "amount").ok).toBe(false);
    }
    expect(parseArg("ordinary text", "Any", "text")).toEqual({ ok: true, value: "ordinary text" });
  });

  it("asks for a point when a decimal has a comma", () => {
    for (const text of ["1,5", "1,000"]) {
      expect(parseArg(text, "decimal", "amount")).toEqual({ ok: false, message: "amount: Use a point for decimals, like 1.5, and no commas." });
    }
  });

  it("keeps empty optional numeric input unset and untyped text untrimmed", () => {
    expect(parseArg("", "int", "amount")).toEqual({ ok: true, value: null });
    expect(parseArg("  ", "decimal", "amount")).toEqual({ ok: true, value: null });
    expect(parseArg("  untyped text  ", "", "value")).toEqual({ ok: true, value: "  untyped text  " });
  });

  it("parses boolean fields explicitly and refuses other words", () => {
    expect(parseArg("TRUE", "bool", "flag")).toEqual({ ok: true, value: true });
    expect(parseArg("false", "bool", "flag")).toEqual({ ok: true, value: false });
    expect(parseArg("yes", "bool", "flag").ok).toBe(false);
  });
});

describe("method argument inputs", () => {
  const transfer = { name: "transfer", arguments: [{ name: "amount", type: "decimal" }, { name: "to", type: "str" }] };

  it("leaves inherited object names empty instead of supplying a prototype value", () => {
    const method = { name: "choose", arguments: [{ name: "constructor", type: "str" }, { name: "toString", type: "str" }] };
    expect(methodArgInput({}, "con_a", "choose", "constructor")).toBe("");
    expect(methodArgInput({ "con_a.choose": {} }, "con_a", "choose", "toString")).toBe("");
    expect(buildMethodKwargs({}, "con_a", method)).toEqual({ ok: true, kwargs: {} });
  });

  it("preserves a parameter named __proto__ as wallet JSON data", () => {
    const method = { name: "choose", arguments: [{ name: "__proto__", type: "str" }] };
    const inputs = withMethodArgInput({}, "con_a", "choose", "__proto__", "selected");
    const result = buildMethodKwargs(inputs, "con_a", method);
    expect(result.ok).toBe(true);
    if (result.ok) expect(JSON.stringify(result.kwargs)).toBe('{"__proto__":"selected"}');
  });

  it("keeps typed arguments scoped to the contract they were entered for", () => {
    const inputs = { [methodArgsKey("con_a", "transfer")]: { amount: "1.5", to: "bob" } };
    expect(buildMethodKwargs(inputs, "con_a", transfer))
      .toEqual({ ok: true, kwargs: { amount: { __fixed__: "1.5" }, to: "bob" } });
    expect(buildMethodKwargs(inputs, "con_b", transfer)).toEqual({ ok: true, kwargs: {} });
  });

  it("passes a whitespace-only string through to the contract", () => {
    const inputs = withMethodArgInput({}, "con_a", "transfer", "to", "  ");
    expect(buildMethodKwargs(inputs, "con_a", transfer)).toEqual({ ok: true, kwargs: { to: "  " } });
  });

  it("reports the first unparsable argument", () => {
    const inputs = { [methodArgsKey("con_a", "transfer")]: { amount: "1,5" } };
    const built = buildMethodKwargs(inputs, "con_a", transfer);
    expect(built.ok).toBe(false);
  });

  it("stores typed text per contract and method without touching other inputs", () => {
    let inputs = withMethodArgInput({}, "con_a", "transfer", "amount", "1");
    inputs = withMethodArgInput(inputs, "con_a", "transfer", "to", "bob");
    inputs = withMethodArgInput(inputs, "con_b", "transfer", "amount", "2");
    inputs = withMethodArgInput(inputs, "con_a", "transfer", "amount", "3");

    expect(methodArgInput(inputs, "con_a", "transfer", "amount")).toBe("3");
    expect(methodArgInput(inputs, "con_a", "transfer", "to")).toBe("bob");
    expect(methodArgInput(inputs, "con_b", "transfer", "amount")).toBe("2");
    expect(methodArgInput(inputs, "con_b", "transfer", "to")).toBe("");
    expect(methodArgInput(inputs, "con_a", "approve", "amount")).toBe("");
  });
});

describe("showing a returned value", () => {
  it.each([
    [{ __fixed__: "1000.5" }, "1000.5"],
    [{ __big_int__: "9007199254740993" }, "9007199254740993"],
    [9007199254740993n, "9007199254740993"],
    ["alice", '"alice"'],
    [null, "None"],
    [undefined, "None"],
    [true, "True"],
    [false, "False"],
    [{}, "{}"],
    [{ rate: { __fixed__: "2.50" }, ids: [{ __big_int__: "9007199254740993" }, 9007199254740993n, "7"], open: true, by: null },
      '{\n  "rate": 2.50,\n  "ids": [\n    9007199254740993,\n    9007199254740993,\n    "7"\n  ],\n  "open": true,\n  "by": null\n}'],
    [{ a: 1, __fixed__: "2" }, '{\n  "a": 1,\n  "__fixed__": "2"\n}'],
  ])("shows value %# as contract source", (value, text) => {
    expect(readableValue(value)).toBe(text);
  });
});

it("writes arguments on one line, without the wallet's wrappers", () => {
  expect(readableValue({ amount: { __fixed__: "1.5" }, to: "alice", ids: [{ __big_int__: "9007199254740993" }] }, 0))
    .toBe('{"amount":1.5,"to":"alice","ids":[9007199254740993]}');
});
