import { useState } from "react";
import { ChevronRight, Code } from "lucide-react";

import type { ExplorerData } from "../hooks/useContractExplorer";
import type { CallFailure, CallMode, CallState } from "../hooks/useContractCalls";
import { signature } from "../lib/contract-check";
import { shortId } from "../lib/format";
import { ArgumentField } from "./ArgumentField";
import { CopyButton } from "./CopyButton";

export interface CallForm {
  valueOf: (argument: string) => string;
  onChange: (argument: string, value: string) => void;
}

interface Props {
  method: ExplorerData["methods"][number];
  form: CallForm;
  state: CallState | undefined;
  busy: boolean;
  walletConnected: boolean;
  /** Start the call, or explain which argument is wrong. */
  onCall: (mode: CallMode) => string | null;
  onConnectWallet: () => void;
  onShowSource: () => void;
}

const FAILURES: Record<CallFailure, string> = {
  "would-fail": "Would fail",
  "not-simulated": "Not simulated",
  "not-executed": "Not executed",
  unanswered: "No answer from the wallet",
};

function CallResult({ state }: { state: CallState }) {
  switch (state.status) {
    case "running":
      return (
        <div className="result" role="status">
          <div className="progress" aria-hidden="true" />
          <p>{state.mode === "send" ? "Simulating first, then approve it in your wallet." : "Simulating…"}</p>
        </div>
      );
    case "simulated":
      return (
        <div className="result result-ok" role="status">
          <p><strong>Would succeed</strong> <span className="cost">{state.chi.toLocaleString("en")} chi</span></p>
          <div className="returned"><span>Returns</span><pre>{state.value}</pre><CopyButton text={state.value} label="Copy value" /></div>
        </div>
      );
    case "failed":
      return (
        <div className="result result-failed" role="alert">
          <p><strong>{FAILURES[state.reason]}</strong></p>
          <p className="result-detail">{state.message}</p>
        </div>
      );
    default:
      return (
        <div className="result result-ok" role="status">
          <p><strong>{state.status === "sent" ? "Executed on-chain" : "Sent, awaiting confirmation"}</strong></p>
          {state.txHash && (
            <p className="hash">Transaction <span className="mono">{shortId(state.txHash)}</span>
              <CopyButton text={state.txHash} label="Copy transaction hash" /></p>
          )}
        </div>
      );
  }
}

export function FunctionCard({ method, form, state, busy, walletConnected, onCall, onConnectWallet, onShowSource }: Props) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const call = (mode: CallMode) => setProblem(onCall(mode));

  return (
    <li className="function" data-open={open}>
      <div className="function-head">
        <button type="button" className="function-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronRight size={14} aria-hidden="true" />
          <code><b>{method.name}</b>{signature(method.arguments.map(({ name }) => name))}</code>
        </button>
        <button type="button" className="icon-button" onClick={onShowSource} aria-label={`Show ${method.name} in the source`} title="Show in the source">
          <Code size={13} aria-hidden="true" />
        </button>
      </div>
      <div className="collapse" inert={!open}>
        <form className="function-body" onSubmit={(event) => { event.preventDefault(); call("simulate"); }}>
          {method.arguments.map(({ name, type }) => (
            <ArgumentField
              key={name}
              id={`call-${method.name}-${name}`}
              name={name}
              type={type}
              value={form.valueOf(name)}
              onChange={(value) => { setProblem(null); form.onChange(name, value); }}
            />
          ))}
          {walletConnected ? (
            <div className="actions">
              <button type="submit" className="button" disabled={busy}>Simulate</button>
              <button type="button" className="button button-seal" disabled={busy} onClick={() => call("send")}>Send transaction</button>
            </div>
          ) : (
            <button type="button" className="button button-ink" onClick={onConnectWallet}>Connect wallet to call</button>
          )}
          {problem && <p className="field-error" role="alert">{problem}</p>}
          {state && !problem && <CallResult key={state.status} state={state} />}
        </form>
      </div>
    </li>
  );
}
