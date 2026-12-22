import { describe, expect, it } from "vitest";

import { checkContract, definitionLine, signature } from "./contract-check";
import { TEMPLATES } from "./contract-templates";

describe("checking a contract", () => {
  it.each(TEMPLATES)("accepts the $name template", ({ code }) => {
    const check = checkContract("template", code);
    expect(check.diagnostics).toEqual([]);
    expect(check.methods?.exports.length).toBeGreaterThan(0);
  });

  it("reports the constructor and the exported functions", () => {
    const check = checkContract("token", "owner = Variable()\n\n@construct\ndef seed(supply: int = 5):\n    owner.set(supply)\n\n@export\ndef read():\n    return owner.get()\n");
    expect(check.methods?.constructor?.params.map((param) => param.name)).toEqual(["supply"]);
    expect(check.methods?.exports.map((method) => method.name)).toEqual(["read"]);
  });

  it("locates a syntax error and offers no methods to deploy", () => {
    const check = checkContract("broken", "@export\ndef a():\n    y = \n");
    expect(check.methods).toBeNull();
    expect(check.diagnostics).toEqual([expect.objectContaining({ severity: "error", line: 3 })]);
  });

  it("explains an empty contract", () => {
    expect(checkContract("empty", "")).toEqual({
      methods: null,
      diagnostics: [expect.objectContaining({ severity: "error", code: "xian.source.invalid" })],
    });
  });
});

describe("finding a function in the source", () => {
  const source = "# def transfer\n\n@export\ndef transfer_from(a):\n    pass\n\n@export\ndef transfer(a):\n    pass\n";

  it.each([["transfer", 8], ["transfer_from", 4], ["missing", null]])("finds %s", (name, line) => {
    expect(definitionLine(source, name)).toBe(line);
  });
});

describe("function signatures", () => {
  it("lists the arguments in order", () => {
    expect(signature(["amount", "to"])).toBe("(amount, to)");
    expect(signature([])).toBe("()");
  });
});
