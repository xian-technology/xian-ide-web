import { describe, expect, it } from "vitest";

import {
  copyFileName, defaultDeploymentName, deploymentName, deploymentNameError, draftFileName, uniqueFileName,
} from "./contract-names";

const draft = { id: "a", name: "token.py", code: "", fromChain: false as const };

describe("draft file names", () => {
  it.each([
    ["token", "token.py"],
    ["  token.py ", "token.py"],
    ["token.s.py", "token.py"],
    ["", null],
    [" .py ", null],
  ])("turns the typed name %j into %j", (typed, expected) => {
    expect(draftFileName(typed)).toBe(expected);
  });

  it("numbers a name that is already taken", () => {
    expect(uniqueFileName("blank.py", [])).toBe("blank.py");
    expect(uniqueFileName("blank.py", ["blank.py"])).toBe("blank_2.py");
    expect(uniqueFileName("blank.py", ["blank.py", "blank_2.py"])).toBe("blank_3.py");
  });

  it("names an editable copy without the on-chain prefix", () => {
    expect(copyFileName("con_token")).toBe("token.py");
    expect(copyFileName("currency")).toBe("currency.py");
  });
});

describe("deployment names", () => {
  it.each([
    ["token.py", "con_token"],
    ["con_token.s.py", "con_token"],
    ["My Token-2.py", "con_my_token_2"],
    [`${"a".repeat(80)}.py`, `con_${"a".repeat(60)}`],
  ])("proposes an accepted name for %s", (fileName, expected) => {
    expect(defaultDeploymentName(fileName)).toBe(expected);
    expect(deploymentNameError(expected)).toBeNull();
  });

  it("prefers the name typed for a draft, even an empty one, and the on-chain name of a snapshot", () => {
    expect(deploymentName(draft)).toBe("con_token");
    expect(deploymentName({ ...draft, deploymentName: "con_mine" })).toBe("con_mine");
    expect(deploymentName({ ...draft, deploymentName: "" })).toBe("");
    expect(deploymentName({ ...draft, name: "currency", fromChain: true, origin: null })).toBe("currency");
  });

  it.each([
    ["", "Enter a name"],
    ["token", "con_"],
    ["con_", "con_"],
    ["con_Token", "lowercase"],
    ["con_my-token", "lowercase"],
    [`con_${"a".repeat(61)}`, "64"],
  ])("explains why the network would refuse %j", (name, reason) => {
    expect(deploymentNameError(name)).toContain(reason);
  });

  it("accepts the longest valid name", () => {
    expect(deploymentNameError(`con_${"a".repeat(60)}`)).toBeNull();
  });
});
