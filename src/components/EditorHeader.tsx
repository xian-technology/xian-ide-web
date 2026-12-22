import { CircleAlert, CircleCheck, Download, FilePen, LoaderCircle, TriangleAlert } from "lucide-react";

import type { IDE } from "../hooks/useIDE";
import type { ContractFile } from "../lib/contract-files";
import { CopyButton } from "./CopyButton";

interface Props { ide: IDE; file: ContractFile; onShowProblems: () => void; onEditCopy: () => void }

function checkSummary({ check, checking }: IDE) {
  if (!check) return { state: "checking", Icon: LoaderCircle, label: "Checking" };
  const errors = check.diagnostics.filter(({ severity }) => severity === "error").length;
  const warnings = check.diagnostics.length - errors;
  if (errors) return { state: "error", Icon: CircleAlert, label: errors === 1 ? "1 problem" : `${errors} problems` };
  if (checking) return { state: "checking", Icon: LoaderCircle, label: "Checking" };
  if (warnings) return { state: "warning", Icon: TriangleAlert, label: warnings === 1 ? "1 warning" : `${warnings} warnings` };
  return { state: "ready", Icon: CircleCheck, label: "Compiles" };
}

function download(file: ContractFile) {
  const url = URL.createObjectURL(new Blob([file.code], { type: "text/x-python" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.fromChain ? `${file.name}.py` : file.name;
  link.click();
  URL.revokeObjectURL(url);
}

export function EditorHeader({ ide, file, onShowProblems, onEditCopy }: Props) {
  const { state, Icon, label } = checkSummary(ide);
  return (
    <div className="editor-head">
      <h1 className="mono" title={file.name}>{file.name}</h1>
      <span className="origin">
        {file.fromChain ? `Read-only, from ${file.origin?.chainId ?? "an unknown network"}` : "Draft, saved in this browser"}
      </span>
      <button type="button" className="check" data-state={state} onClick={onShowProblems} title="Show problems">
        <Icon key={state} size={14} aria-hidden="true" /> {label}
      </button>
      {file.fromChain && (
        <button type="button" className="button button-small" onClick={onEditCopy}>
          <FilePen size={13} aria-hidden="true" /> Edit a copy
        </button>
      )}
      <CopyButton text={file.code} label="Copy source" />
      <button type="button" className="icon-button" onClick={() => download(file)} aria-label="Download source" title="Download source">
        <Download size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
