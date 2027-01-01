import { useEffect, useState } from "react";
import { ArrowRight, RefreshCw } from "lucide-react";

import type { Outcome } from "../lib/outcome";

type ReadState = (key: string) => Promise<Outcome<string>>;

function StateValue({ result }: { result: Outcome<string> | null }) {
  if (!result) return <span className="skeleton skeleton-value" aria-label="Reading" />;
  return result.ok
    ? <pre className="state-value">{result.value}</pre>
    : <p className="field-error" role="alert">{result.message}</p>;
}

/** Each submitted lookup gets its own identity, even when the key stays the same. */
type Lookup = { key: string };

function useStateRead(readState: ReadState, request: string | Lookup | null, revision: number) {
  const [read, setRead] = useState<{
    request: string | Lookup; revision: number; readState: ReadState; result: Outcome<string>;
  } | null>(null);
  useEffect(() => {
    if (request === null) return;
    let active = true;
    const key = typeof request === "string" ? request : request.key;
    void readState(key).then((result) => {
      if (active) setRead({ request, revision, readState, result });
    });
    return () => { active = false; };
  }, [readState, request, revision]);
  return read?.request === request && read.revision === revision && read.readState === readState ? read.result : null;
}

function VariableRow({ contract, name, revision, readState }: {
  contract: string; name: string; revision: number; readState: ReadState;
}) {
  const result = useStateRead(readState, `${contract}.${name}`, revision);
  return <li className="state-row"><code>{name}</code><StateValue result={result} /></li>;
}

function HashRow({ contract, name, revision, readState }: {
  contract: string; name: string; revision: number; readState: ReadState;
}) {
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState<Lookup | null>(null);
  const result = useStateRead(readState, asked, revision);
  return (
    <li className="state-row">
      <code>{name}</code>
      <form
        className="input-with-button"
        onSubmit={(event) => {
          event.preventDefault();
          if (typed.trim()) setAsked({ key: `${contract}.${name}:${typed.trim()}` });
        }}
      >
        <input
          className="input mono"
          value={typed}
          placeholder="key or key:key"
          aria-label={`Key in ${name}`}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => { setTyped(event.target.value); setAsked(null); }}
        />
        <button type="submit" className="icon-button" aria-label={`Look up in ${name}`} title="Look up" disabled={!typed.trim()}>
          <ArrowRight size={15} aria-hidden="true" />
        </button>
      </form>
      {asked !== null && <StateValue result={result} />}
    </li>
  );
}

/** The stored values of a contract: variables at once, keyed records on request. */
export function StateList({ contract, variables, hashes, readState }: {
  contract: string; variables: string[]; hashes: string[]; readState: ReadState;
}) {
  const [revision, setRevision] = useState(0);
  if (variables.length + hashes.length === 0) return <p className="hint">This contract stores nothing.</p>;
  return (
    <>
      {variables.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Variables</h2>
            <button type="button" className="icon-button" onClick={() => setRevision(revision + 1)} aria-label="Read again" title="Read again">
              <RefreshCw key={revision} className={revision ? "turn-in" : ""} size={14} aria-hidden="true" />
            </button>
          </div>
          <ul>{variables.map((name) => <VariableRow key={name} {...{ contract, name, revision, readState }} />)}</ul>
        </section>
      )}
      {hashes.length > 0 && (
        <section>
          <div className="section-head"><h2>Records by key</h2></div>
          <ul>{hashes.map((name) => <HashRow key={name} {...{ contract, name, revision, readState }} />)}</ul>
        </section>
      )}
    </>
  );
}
