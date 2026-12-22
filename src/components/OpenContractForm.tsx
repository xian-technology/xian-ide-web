import { useState, type FormEvent } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";

import type { IDE } from "../hooks/useIDE";

/** Open a deployed contract by name, with the answer shown where it was asked. */
export function OpenContractForm({ ide, id, onOpened }: { ide: IDE; id: string; onOpened?: () => void }) {
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const wanted = name.trim();
    if (!wanted || loading) return;
    setLoading(true);
    const outcome = await ide.loadContract(wanted);
    setLoading(false);
    setError(outcome.ok ? null : outcome.message);
    if (!outcome.ok) return;
    setName("");
    onOpened?.();
  };

  return (
    <form className="open-contract" onSubmit={(event) => void submit(event)}>
      <div className="input-with-button">
        <input
          id={id}
          className="input mono"
          value={name}
          placeholder="con_name or currency"
          aria-label="Name of a contract on the network"
          aria-invalid={error !== null}
          aria-describedby={error ? `${id}-error` : undefined}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => { setName(event.target.value); setError(null); }}
        />
        <button type="submit" className="icon-button" aria-label="Open contract" title="Open contract" disabled={!name.trim() || loading}>
          {loading ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <ArrowRight size={15} aria-hidden="true" />}
        </button>
      </div>
      {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
    </form>
  );
}
