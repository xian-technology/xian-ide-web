import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  compileContractArtifacts,
  compilerErrorMessage,
  DEFAULT_VM_PROFILE,
  diagnoseContract,
  getCompilerVersion,
  toEditorDiagnostic,
} from "./compiler";
import { TEMPLATES, TOKEN_CONTRACT } from "./contract-templates";

const COMPLEX_LEDGER_SOURCE = `
LedgerEvent = LogEvent(
    "LedgerTransfer",
    {
        "sender": indexed(str),
        "recipient": indexed(str),
        "amount": int,
    },
)

owner = Variable()
total_supply = Variable()
balances = Hash(default_value=0)
allowances = Hash(default_value=0)
audit_log = Hash()
audit_count = Variable()


def require_positive(amount: int):
    assert isinstance(amount, int), "amount must be an integer!"
    assert amount > 0, "amount must be positive!"


def record(action: str, account: str, amount: int):
    index = audit_count.get()
    audit_log[index, "action"] = action
    audit_log[index, "account"] = account
    audit_log[index, "amount"] = amount
    audit_count.set(index + 1)


@construct
def seed(initial_owner: str = None, supply: int = 0):
    if initial_owner is None or initial_owner == "":
        initial_owner = ctx.caller
    require_positive(supply)
    owner.set(initial_owner)
    total_supply.set(supply)
    balances[initial_owner] = supply
    audit_count.set(0)
    record("seed", initial_owner, supply)


@export
def transfer(amount: int, to: str):
    require_positive(amount)
    sender = ctx.caller
    assert isinstance(to, str) and to != "", "recipient required!"
    assert balances[sender] >= amount, "insufficient balance!"
    balances[sender] -= amount
    balances[to] += amount
    record("transfer", sender, amount)
    LedgerEvent({"sender": sender, "recipient": to, "amount": amount})
    return balances[sender]


@export
def approve(amount: int, spender: str):
    require_positive(amount)
    assert isinstance(spender, str) and spender != "", "spender required!"
    allowances[ctx.caller, spender] = amount
    record("approve", spender, amount)
    return allowances[ctx.caller, spender]


@export
def transfer_from(amount: int, owner_account: str, to: str):
    require_positive(amount)
    spender = ctx.caller
    assert allowances[owner_account, spender] >= amount, "allowance too low!"
    assert balances[owner_account] >= amount, "insufficient balance!"
    allowances[owner_account, spender] -= amount
    balances[owner_account] -= amount
    balances[to] += amount
    record("transfer_from", owner_account, amount)
    LedgerEvent({"sender": owner_account, "recipient": to, "amount": amount})
    return allowances[owner_account, spender]


@export
def batch_transfer(recipients: list[str], amounts: list[int]):
    assert len(recipients) == len(amounts), "batch length mismatch!"
    sent = 0
    i = 0
    while i < len(recipients):
        transfer(amounts[i], recipients[i])
        sent += amounts[i]
        i += 1
    return sent


@export
def snapshot(accounts: list[str]) -> dict:
    result = {}
    for account in accounts:
        result[account] = balances[account]
    return result
`;

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

describe("WASM compiler integration", () => {
  it("builds hash-checked xian_vm_v2 deployment artifacts for a complex contract", () => {
    const artifacts = compileContractArtifacts(
      "con_complex_ledger",
      COMPLEX_LEDGER_SOURCE
    );

    expect(artifacts).toMatchObject({
      format: "xian_contract_artifact_v1",
      module_name: "con_complex_ledger",
      vm_profile: DEFAULT_VM_PROFILE,
    });
    expect(artifacts.runtime_code).toBeUndefined();
    expect(artifacts.hashes?.source_sha256).toBe(sha256(artifacts.source!));
    expect(artifacts.hashes?.vm_ir_sha256).toBe(sha256(artifacts.vm_ir_json!));

    const ir = JSON.parse(artifacts.vm_ir_json!);
    expect(JSON.stringify(ir)).toContain("batch_transfer");
    expect(JSON.stringify(ir)).toContain("LedgerTransfer");
  });

  it.each(TEMPLATES)("compiles the $name template without a finding", ({ code }) => {
    expect(diagnoseContract("con_template", code)).toEqual([]);
    expect(compileContractArtifacts("con_template", code).vm_ir_json).toBeTruthy();
  });

  it("offers a token with everything XSC-001 asks for", () => {
    const ir = compileContractArtifacts("con_token", TOKEN_CONTRACT).vm_ir_json;
    const wanted = [
      "token_name", "token_symbol", "token_logo_url", "token_logo_svg", "token_website", "total_supply",
      "Transfer", "Approve", "lowercase hex",
    ];
    expect(wanted.filter((part) => !ir.includes(part))).toEqual([]);
    expect(TOKEN_CONTRACT.match(/TransferEvent\(\{/g)).toHaveLength(2);
    expect(TOKEN_CONTRACT.match(/ApproveEvent\(\{/g)).toHaveLength(1);
  });

  it("exposes stable compiler metadata to the browser bundle", () => {
    expect(getCompilerVersion()).toMatchObject({
      artifact_format: "xian_contract_artifact_v1",
      vm_profile: "xian_vm_v2",
      supported_vm_profiles: expect.arrayContaining(["xian_vm_v1", "xian_vm_v2"]),
    });
  });

  it("surfaces compiler diagnostics without the full JSON payload", () => {
    expect(() =>
      compileContractArtifacts(
        "con_bad",
        "value = 1\n\n@export\ndef set_value():\n    global value\n    value = 2\n"
      )
    ).toThrow();

    try {
      compileContractArtifacts(
        "con_bad",
        "value = 1\n\n@export\ndef set_value():\n    global value\n    value = 2\n"
      );
    } catch (error) {
      expect(compilerErrorMessage(error)).toContain(
        "xian.syntax.unsupported_statement.global"
      );
    }
  });

  it("returns structured diagnostics for editor markers", () => {
    const source = "value = 1\n\n@export\ndef set_value():\n    global value\n    value = 2\n";
    const diagnostics = diagnoseContract(
      "con_bad",
      source,
    );

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: "error",
          code: "xian.syntax.unsupported_statement.global",
        }),
      ])
    );

    const marker = toEditorDiagnostic(diagnostics[0]!, source.split("\n"));
    expect(marker).toMatchObject({
      severity: "error",
      code: diagnostics[0]!.code,
    });
    expect(marker.line).toBeGreaterThan(0);
    expect(marker.col).toBeGreaterThan(0);
  });

  it("marks the unsupported expression after a non-BMP character", () => {
    const body = '    return ("😀", lambda: 1)';
    const lines = ["@export", "def sample():", body];
    const diagnostics = diagnoseContract("con_sample", lines.join("\n"));
    const marker = toEditorDiagnostic(diagnostics[0]!, lines);

    expect(marker).toMatchObject({
      line: 3,
      col: body.indexOf("lambda") + 1,
      endCol: body.indexOf(")") + 1,
    });
  });

  it("marks the authored parameter even when compiler normalization moves its line", () => {
    const lines = ["# Header", "", "@export", "def report(", "  amount  : int, /,", "):", "  return amount"];
    const [diagnostic] = diagnoseContract("con_sample", lines.join("\n"));
    expect(toEditorDiagnostic(diagnostic!, lines)).toMatchObject({
      code: "xian.ir.lowering_error",
      line: 5,
      col: 3,
      endLine: 5,
      endCol: 16,
    });
  });

  it("places compiler diagnostics without a range at the first position", () => {
    const marker = toEditorDiagnostic({ severity: "warning", code: "W1", message: "warning" }, []);
    expect(marker).toMatchObject({ severity: "warning", line: 1, col: 1, endLine: 1, endCol: 1 });
  });

  it("uses V2 numeric diagnostics", () => {
    const exact = "@export\ndef quote(amount: decimal):\n    return quantize(amount, 2, 'floor')";
    expect(diagnoseContract("con_quote", exact)).toEqual([]);
    expect(
      diagnoseContract("con_quote", exact.replace("amount: decimal", "amount: float"))
    ).toContainEqual(expect.objectContaining({ severity: "error", code: "xian.lint.E014" }));
  });

  it("diagnoses retired proof calls in the browser editor", () => {
    const source = "@export\ndef check():\n    return zk.verify_groth16('key', 'proof', [])";
    expect(diagnoseContract("con_check", source)).toContainEqual(
      expect.objectContaining({ severity: "error", message: expect.stringContaining("implicit zk host module has been retired") })
    );
  });
});
