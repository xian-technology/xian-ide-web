import { describe, expect, it } from "vitest";

import { lookupsFor, matchCommands } from "./commands";

const commands = [
  { id: "deploy", group: "Contract", label: "Deploy contract" },
  { id: "wallet", group: "Wallet", label: "Connect wallet" },
  { id: "token", group: "New draft", label: "Token" },
];
const ids = (query: string) => matchCommands(commands, query).map(({ id }) => id);

describe("searching commands", () => {
  it("shows everything until something is typed", () => {
    expect(ids("  ")).toEqual(["deploy", "wallet", "token"]);
  });

  it("matches every typed word against the group and the label, in any order", () => {
    expect(ids("CON")).toEqual(["deploy", "wallet"]);
    expect(ids("token new")).toEqual(["token"]);
    expect(ids("deploy wallet")).toEqual([]);
  });
});

describe("looking up what was typed on the network", () => {
  it.each([
    ["currency", { contract: "currency" }],
    [" con_token ", { contract: "con_token" }],
    ["currency.balances:abc", { stateKey: "currency.balances:abc" }],
    ["", {}],
    ["deploy contract", {}],
    ["Token", {}],
    ["con_token.", {}],
  ])("reads %j as %j", (query, expected) => {
    expect(lookupsFor(query)).toEqual(expected);
  });
});
