import { useEffect, useRef, useState } from "react";
import { ChevronUp, CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";

import type { IDE } from "../hooks/useIDE";
import type { DrawerTab } from "../hooks/useLayout";
import type { EditorDiagnostic } from "../lib/compiler";
import { CopyButton } from "./CopyButton";
import { Tabs } from "./Tabs";

interface Props {
  ide: IDE;
  tab: DrawerTab | null;
  onTabChange: (tab: DrawerTab | null) => void;
  onShowProblem: (problem: EditorDiagnostic) => void;
}

function Problems({ ide, onShowProblem }: Pick<Props, "ide" | "onShowProblem">) {
  if (!ide.activeFile) return <p className="hint">Open a contract to see what the compiler finds.</p>;
  if (!ide.check) return <p className="hint">Checking the contract…</p>;
  if (ide.check.diagnostics.length === 0) {
    return <p className="hint hint-ok"><CircleCheck size={15} aria-hidden="true" /> {ide.activeFile.name} compiles without problems.</p>;
  }
  return (
    <ul className="problems">
      {ide.check.diagnostics.map((problem, index) => {
        const Icon = problem.severity === "warning" ? TriangleAlert : CircleAlert;
        return (
          <li key={index}>
            <button type="button" onClick={() => onShowProblem(problem)}>
              <Icon size={14} className={`tone-${problem.severity}`} aria-label={problem.severity} />
              <span>{problem.message}</span>
              <span className="problem-code mono">{problem.code}</span>
              <span className="problem-line">Line {problem.line}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function StatePrompt({ ide }: { ide: IDE }) {
  const [stateKey, setStateKey] = useState("");
  return (
    <form
      className="state-prompt"
      onSubmit={(event) => { event.preventDefault(); if (stateKey.trim()) void ide.queryState(stateKey.trim()); }}
    >
      <label htmlFor="state-key">Read state</label>
      <input id="state-key" className="mono" value={stateKey} placeholder="currency.balances:address" autoComplete="off"
        spellCheck={false} onChange={(event) => setStateKey(event.target.value)} />
      <button type="submit" className="button button-small" disabled={!stateKey.trim()}>Read</button>
    </form>
  );
}

function Activity({ ide }: { ide: IDE }) {
  const endRef = useRef<HTMLLIElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [ide.activity]);
  return (
    <>
      <div className="drawer-scroll">
        {ide.activity.length === 0
          ? <p className="hint">Deployments, calls and state lookups are recorded here.</p>
          : (
            <ul className="activity">
              {ide.activity.map((entry) => (
                <li key={entry.id} data-type={entry.type}>
                  <time>{new Date(entry.timestamp).toLocaleTimeString()}</time>
                  <pre>{entry.message}</pre>
                  <CopyButton text={entry.message} label="Copy entry" />
                </li>
              ))}
              <li ref={endRef} aria-hidden="true" />
            </ul>
          )}
      </div>
      <StatePrompt ide={ide} />
    </>
  );
}

export function Drawer({ ide, tab, onTabChange, onShowProblem }: Props) {
  const problems = ide.check?.diagnostics.length ?? 0;
  const failing = ide.check?.diagnostics.some(({ severity }) => severity === "error");
  return (
    <>
      <div className="drawer-head">
        <Tabs
          label="Problems and activity"
          selected={tab}
          onSelect={(next) => onTabChange(next === tab ? null : next)}
          tabs={[
            {
              id: "problems", label: "Problems",
              badge: problems > 0 && <span className={`count ${failing ? "count-error" : "count-warning"}`}>{problems}</span>,
            },
            { id: "activity", label: "Activity", badge: ide.activity.length > 0 && <span className="count">{ide.activity.length}</span> },
          ]}
        />
        {tab === "activity" && ide.activity.length > 0 && (
          <button type="button" className="button button-small button-plain" onClick={ide.clearActivity}>Clear</button>
        )}
        <button
          type="button"
          className="icon-button desktop-only drawer-toggle"
          data-open={tab !== null}
          aria-label={tab === null ? "Open the drawer" : "Close the drawer"}
          onClick={() => onTabChange(tab === null ? "activity" : null)}
        >
          <ChevronUp size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="drawer-body" inert={tab === null}>
        {tab === "problems" && <div className="drawer-scroll"><Problems ide={ide} onShowProblem={onShowProblem} /></div>}
        {tab === "activity" && <Activity ide={ide} />}
      </div>
    </>
  );
}
