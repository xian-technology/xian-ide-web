// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api.js";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import type { ContractFile } from "../lib/contract-files";
import { ContractEditor, type CodeEditor } from "./ContractEditor";

const draft: ContractFile = { id: "draft", name: "a.py", code: "draft = Variable()\n", fromChain: false };
const other: ContractFile = { id: "other", name: "b.py", code: "other = Variable()\n", fromChain: false };
const snapshot: ContractFile = { id: "chain", name: "con_c", code: "chain = Variable()\n", fromChain: true, origin: null };

beforeAll(() => {
  // What Monaco asks of a browser and jsdom lacks.
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const canvas = new Proxy({}, { get: (_, name) => (name === "measureText" ? () => ({ width: 8 }) : () => ({ data: [] })) });
  HTMLCanvasElement.prototype.getContext = (() => canvas) as never;
  Object.assign(document, { fonts: { ready: Promise.resolve() }, queryCommandSupported: () => false });
  loader.config({ monaco: monaco as never });
});
afterEach(cleanup);

it("reports an edit for the file it was made in, whatever is opened next", async () => {
  const saved: Record<string, string> = {};
  let editor: CodeEditor | null = null;
  const onReady = (ready: CodeEditor | null) => { editor = ready; };
  const show = (file: ContractFile) => (
    <ContractEditor file={file} theme="light" diagnostics={[]} onReady={onReady}
      onChange={(id, code) => { saved[id] = code; }} />
  );
  const view = render(show(draft));
  await waitFor(() => expect(editor).not.toBeNull());

  for (const file of [snapshot, draft, other, snapshot, other, draft]) {
    view.rerender(show(file));
    await waitFor(() => expect(editor?.getValue()).toBe(file.code));
  }
  expect(saved.draft ?? draft.code).toBe(draft.code);
  expect(saved.other ?? other.code).toBe(other.code);

  editor!.getModel()!.setValue("draft = Hash()\n");
  expect(saved.draft).toBe("draft = Hash()\n");
  expect(saved.other ?? other.code).toBe(other.code);
});
