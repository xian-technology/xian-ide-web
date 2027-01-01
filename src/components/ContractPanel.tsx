import { useState } from "react";

import type { ExplorerData } from "../hooks/useContractExplorer";
import { shownCall, type CallMode } from "../hooks/useContractCalls";
import type { IDE } from "../hooks/useIDE";
import { buildMethodKwargs, methodArgInput, methodArgsKey, withMethodArgInput, type MethodArgInputs } from "../lib/contract-args";
import type { ChainContractFile } from "../lib/contract-files";
import { networkName, originName } from "../lib/network";
import { FunctionCard } from "./FunctionCard";
import { StateList } from "./StateList";
import { Tabs } from "./Tabs";

interface Props {
  ide: IDE;
  file: ChainContractFile;
  inputs: MethodArgInputs;
  onInputsChange: (update: (inputs: MethodArgInputs) => MethodArgInputs) => void;
  onConnectWallet: () => void;
  onShowFunction: (name: string) => void;
}

/** A snapshot from another network can be read, but not called. */
function OtherNetwork({ ide, file }: Pick<Props, "ide" | "file">) {
  const { origin } = file;
  const [error, setError] = useState<string | null>(null);
  const elsewhere = origin !== null && origin.rpcUrl !== ide.networkUrl;
  const here = ide.networkOrigin;
  const reopen = async () => {
    const outcome = await ide.loadContract(file.name);
    setError(outcome.ok ? null : outcome.message);
  };
  if (ide.networkStatus === "connecting") return <p className="hint">Connecting to {networkName(ide.networkUrl)}…</p>;
  return (
    <div className="notice">
      <h2>{origin ? `Opened from ${originName(origin, here)}` : "Opened from an unknown network"}</h2>
      <p>
        You can read this copy. To call the contract or look up its state,
        {elsewhere ? " switch to its network" : " connect to its network"}
        {here ? `, or open the contract of the same name on ${originName(here, origin)}.` : "."}
      </p>
      {origin && (elsewhere || !here) && (
        <button type="button" className="button button-ink" onClick={() => ide.changeNetwork(origin.rpcUrl)}>
          {elsewhere ? `Switch to ${networkName(origin.rpcUrl)}` : "Try again"}
        </button>
      )}
      {here && (
        <button type="button" className="button" onClick={() => void reopen()}>Open on {originName(here, origin)}</button>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

function FunctionList({ data, ...props }: Props & { data: ExplorerData }) {
  const { ide, file, inputs, onInputsChange } = props;
  const [filter, setFilter] = useState("");
  if (data.methods.length === 0) return <p className="hint">This contract exports no functions.</p>;
  const shown = data.methods.filter(({ name }) => name.toLowerCase().includes(filter.trim().toLowerCase()));

  const stateOf = (method: string) => {
    const key = methodArgsKey(file.id, method);
    return shownCall(ide.calls[key], ide.walletAccount, inputs[key]);
  };

  const call = (method: ExplorerData["methods"][number]) => (mode: CallMode) => {
    const built = buildMethodKwargs(inputs, file.id, method);
    if (!built.ok) return built.message;
    void ide.callFunction(mode, method.name, built.kwargs, inputs);
    return null;
  };

  return (
    <>
      {data.methods.length > 8 && (
        <input className="input" type="search" placeholder="Filter functions" aria-label="Filter functions"
          value={filter} onChange={(event) => setFilter(event.target.value)} />
      )}
      <ul className="functions">
        {shown.map((method) => (
          <FunctionCard
            key={method.name}
            method={method}
            form={{
              valueOf: (argument) => methodArgInput(inputs, file.id, method.name, argument),
              onChange: (argument, value) =>
                onInputsChange((current) => withMethodArgInput(current, file.id, method.name, argument, value)),
            }}
            state={stateOf(method.name)}
            busy={ide.busy}
            walletConnected={ide.walletAccount !== null}
            onCall={call(method)}
            onConnectWallet={props.onConnectWallet}
            onShowSource={() => props.onShowFunction(method.name)}
          />
        ))}
      </ul>
    </>
  );
}

export function ContractPanel(props: Props) {
  const { ide, file } = props;
  const [tab, setTab] = useState<"functions" | "state">("functions");
  if (!ide.explorer.file) return <div className="panel-content"><OtherNetwork ide={ide} file={file} /></div>;

  const { result } = ide.explorer;
  if (!result) {
    return (
      <div className="panel-content" aria-label="Loading the contract" aria-busy="true">
        {[0, 1, 2, 3, 4].map((row) => <span key={row} className="skeleton" />)}
      </div>
    );
  }
  if (!result.ok) {
    return (
      <div className="panel-content">
        <div className="notice" role="alert">
          <h2>The contract could not be read</h2>
          <p>{result.message}</p>
          <button type="button" className="button button-ink" onClick={() => ide.changeNetwork(ide.networkUrl)}>Try again</button>
        </div>
      </div>
    );
  }
  const { value: data } = result;
  return (
    <>
      <Tabs
        label="Contract"
        selected={tab}
        onSelect={setTab}
        tabs={[
          { id: "functions", label: "Functions", badge: <span className="count">{data.methods.length}</span> },
          { id: "state", label: "State", badge: <span className="count">{data.variables.length + data.hashes.length}</span> },
        ]}
      />
      <div className="panel-content" key={tab}>
        {tab === "functions"
          ? <FunctionList {...props} data={data} />
          : <StateList contract={file.name} variables={data.variables} hashes={data.hashes} readState={ide.readState} />}
      </div>
    </>
  );
}
