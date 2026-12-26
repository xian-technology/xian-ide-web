import { encodeRuntime, fixed, NO_COMMAS, parseContractJson } from "@xian-tech/client";
import { json, stringifyJson, type JsonNode } from "@xian-tech/types/contract-arguments";
import { DEFAULT_VM_PROFILE } from "./profile";

type ArgParseResult =
  | { ok: true; value: unknown }
  | { ok: false; message: string };

function exactInteger(text: string): bigint {
  if (!/^[+-]?[0-9]+$/.test(text)) throw new Error("expected a decimal integer");
  return BigInt(text);
}

function argumentValue(text: string, type: string): unknown {
  switch (type) {
    case "int": return exactInteger(text);
    case "decimal":
      if (text.includes(",")) throw new Error(NO_COMMAS);
      return fixed(text);
    case "bool": {
      if (text.toLowerCase() === "true") return true;
      if (text.toLowerCase() === "false") return false;
      throw new Error("expected true or false");
    }
    case "list":
    case "dict":
    case "any":
    case "json": {
      let value: unknown;
      try {
        value = parseContractJson(text);
      } catch (error) {
        if (type === "any" && error instanceof SyntaxError) return text;
        throw error;
      }
      if (type === "list" && !Array.isArray(value)) throw new Error("expected a JSON array");
      if (type === "dict" && !text.startsWith("{")) {
        throw new Error("expected a JSON object");
      }
      return value;
    }
    default: return text;
  }
}

export function parseArg(value: string, annotation: string, argName: string): ArgParseResult {
  const type = annotation.toLowerCase().split("[", 1)[0];
  const isText = type === "str" || !type;
  const text = isText ? value : value.trim();
  if (!text) return { ok: true, value: null };
  if (isText) return { ok: true, value: text };
  try {
    const parsed = argumentValue(text, type);
    // Wallet requests use JSON-compatible wrappers. Use the same shapes for
    // simulation so the estimated call and signed call have identical inputs.
    return { ok: true, value: JSON.parse(encodeRuntime(parsed, DEFAULT_VM_PROFILE)) };
  } catch (error) {
    return { ok: false, message: `${argName}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export function displayValue(value: unknown, indent?: number): string {
  return JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() : item, indent);
}

const NUMBER_WRAPPERS = ["__fixed__", "__big_int__"];

/** The exact digits of a number too large or too precise for a JavaScript number. */
function exactNumber(value: object): string | null {
  const [entry, ...others] = Object.entries(value);
  return entry && others.length === 0 && NUMBER_WRAPPERS.includes(entry[0]) ? String(entry[1]) : null;
}

function jsonNode(value: unknown): JsonNode {
  if (value === null || value === undefined) return json.null();
  if (typeof value === "boolean") return json.bool(value);
  if (typeof value === "number" || typeof value === "bigint") return json.num(String(value));
  if (Array.isArray(value)) return json.arr(value.map(jsonNode));
  if (typeof value !== "object") return json.str(String(value));
  const digits = exactNumber(value);
  if (digits !== null) return json.num(digits);
  return json.obj(Object.entries(value).map(([key, item]) => [key, jsonNode(item)]));
}

/** A returned value as a contract author would write it; lists and dicts as the argument fields accept them. */
export function readableValue(value: unknown, indent = 2): string {
  if (value === null || value === undefined) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  return stringifyJson(jsonNode(value), indent);
}

/** Typed argument inputs, keyed by `methodArgsKey(contract, method)` then argument name. */
export type MethodArgInputs = Record<string, Record<string, string>>;

export type KwargsBuildResult =
  | { ok: true; kwargs: Record<string, unknown> }
  | { ok: false; message: string };

export function methodArgsKey(contract: string, method: string): string {
  return `${contract}.${method}`;
}

/** The text typed for one argument of `contract.method`, or "" when none. */
export function methodArgInput(
  inputs: MethodArgInputs,
  contract: string,
  method: string,
  arg: string,
): string {
  const args = inputs[methodArgsKey(contract, method)];
  return args !== undefined && Object.hasOwn(args, arg) ? args[arg] ?? "" : "";
}

/** `inputs` with one argument of `contract.method` set; other methods keep theirs. */
export function withMethodArgInput(
  inputs: MethodArgInputs,
  contract: string,
  method: string,
  arg: string,
  value: string,
): MethodArgInputs {
  const key = methodArgsKey(contract, method);
  return { ...inputs, [key]: { ...inputs[key], [arg]: value } };
}

export function buildMethodKwargs(
  inputs: MethodArgInputs,
  contract: string,
  method: { name: string; arguments: Array<{ name: string; type: string }> },
): KwargsBuildResult {
  const entries: [string, unknown][] = [];
  for (const argument of method.arguments) {
    const raw = methodArgInput(inputs, contract, method.name, argument.name);
    if (raw === "") continue;
    const parsed = parseArg(raw, argument.type, `${method.name}.${argument.name}`);
    if (!parsed.ok) return parsed;
    entries.push([argument.name, parsed.value]);
  }
  return { ok: true, kwargs: Object.fromEntries(entries) };
}
