import type { ReactNode, RefObject } from "react";
import { fieldValue, type ContractMethods } from "@xian-tech/types/contract-arguments";
import { CircleAlert, Code } from "lucide-react";

import type { DeployState } from "../hooks/useDeployments";
import type { IDE } from "../hooks/useIDE";
import { signature } from "../lib/contract-check";
import type { ContractFile } from "../lib/contract-files";
import { deploymentName, deploymentNameError } from "../lib/contract-names";
import type { ConstructorForm } from "../lib/deployment";
import { shortId } from "../lib/format";
import { networkName, sameChainOrigin } from "../lib/network";
import { nextDeployStep, type DeployStep } from "../lib/next-step";
import { ArgumentField } from "./ArgumentField";
import { CopyButton } from "./CopyButton";
import { Seal } from "./Seal";

interface Props {
  ide: IDE;
  file: ContractFile;
  form: ConstructorForm;
  onFormChange: (form: ConstructorForm) => void;
  formRef: RefObject<HTMLFormElement | null>;
  onShowProblems: () => void;
  onChooseNetwork: () => void;
  onConnectWallet: () => void;
  onOpenDeployed: (name: string) => void;
  onShowFunction: (name: string) => void;
}

const WAITING: ReadonlySet<DeployStep["kind"]> = new Set(["checking", "connecting"]);

function stepLabel(step: DeployStep, name: string): string {
  switch (step.kind) {
    case "checking": return "Checking the contract…";
    case "fix-problems": return step.count === 1 ? "Show the problem" : `Show ${step.count} problems`;
    case "fix-name": return "Correct the name";
    case "connecting": return "Connecting to the network…";
    case "choose-network": return "Choose a network";
    case "connect-wallet": return "Connect wallet";
    case "open": return `Open ${name}`;
    case "deploy": return `Deploy ${name}`;
  }
}

function Progress({ state }: { state: DeployState }) {
  if (state.status === "running") {
    return (
      <div className="result" role="status">
        <div className="progress" aria-hidden="true" />
        <p><strong>Approve {state.name} in your wallet.</strong> The network confirms it after that.</p>
      </div>
    );
  }
  if (state.status === "failed") {
    return (
      <div className="result result-failed" role="alert">
        <p><CircleAlert size={15} aria-hidden="true" /> <strong>{state.unanswered ? `No answer from the wallet about ${state.name}` : `${state.name} was not deployed`}</strong></p>
        <p className="result-detail">{state.message}</p>
      </div>
    );
  }
  const deployed = state.status === "deployed";
  return (
    <div className="result result-sealed" role="status">
      {deployed && <Seal size={44} className="stamp" />}
      <p>
        <strong>{deployed ? `${state.name} is on-chain` : `${state.name} was sent`}</strong><br />
        {deployed ? `Deployed to ${state.origin.chainId}.` : "The network has not confirmed it yet."}
      </p>
      {state.txHash && (
        <p className="hash">Transaction <span className="mono">{shortId(state.txHash)}</span>
          <CopyButton text={state.txHash} label="Copy transaction hash" /></p>
      )}
      <p className="hint">To deploy the draft again, give it another name.</p>
    </div>
  );
}

function ConstructorFields({ method, form, onChange }: {
  method: ContractMethods["constructor"];
  form: ConstructorForm;
  onChange: (form: ConstructorForm) => void;
}): ReactNode {
  if (!method?.params.length) return null;
  return (
    <fieldset>
      <legend>Constructor arguments</legend>
      {method.params.map((param) => (
        <ArgumentField
          key={param.name}
          id={`constructor-${param.name}`}
          name={param.name}
          type={param.annotation ?? param.type}
          hint={param.required ? undefined : `Default: ${param.defaultText ?? "None"}`}
          value={fieldValue(form.values, param.name) ?? ""}
          error={fieldValue(form.errors, param.name)}
          onChange={(value) => onChange({
            values: { ...form.values, [param.name]: value },
            errors: Object.fromEntries(Object.entries(form.errors).filter(([name]) => name !== param.name)),
          })}
        />
      ))}
    </fieldset>
  );
}

/** Everything a deployment will use, and the one step that is still missing. */
export function DeployPanel(props: Props) {
  const { ide, file, form, formRef } = props;
  const name = deploymentName(file);
  const nameError = deploymentNameError(name);
  const { methods } = ide;
  const deployment = ide.deployments[file.id];
  const step = nextDeployStep({
    check: ide.check,
    name,
    networkStatus: ide.networkStatus,
    walletAccount: ide.walletAccount,
    deployedName: deployment && "origin" in deployment && sameChainOrigin(deployment.origin, ide.networkOrigin)
      ? deployment.name
      : null,
  });

  const takeStep: Record<DeployStep["kind"], () => void> = {
    checking: () => {},
    connecting: () => {},
    "fix-problems": props.onShowProblems,
    "fix-name": () => formRef.current?.querySelector<HTMLInputElement>("#deployment-name")?.focus(),
    "choose-network": props.onChooseNetwork,
    open: () => props.onOpenDeployed(name),
    "connect-wallet": props.onConnectWallet,
    deploy: () => props.onFormChange({ ...form, errors: ide.deploy(file, form.values) ?? {} }),
  };

  return (
    <div className="panel-content">
      <form
        ref={formRef}
        className="deploy"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!ide.busy) takeStep[step.kind]();
        }}
      >
        <h2>Deploy</h2>
        <div className="field">
          <label htmlFor="deployment-name">Name on the network</label>
          <input
            id="deployment-name"
            className="input mono"
            value={name}
            aria-invalid={nameError !== null}
            aria-describedby={nameError ? "deployment-name-error" : undefined}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => ide.updateDraft(file.id, { deploymentName: event.target.value.trim() })}
          />
          {nameError && <span className="field-error" id="deployment-name-error">{nameError}</span>}
        </div>
        <ConstructorFields method={methods?.constructor ?? null} form={form} onChange={props.onFormChange} />
        <dl className="facts">
          <dt>Network</dt>
          <dd>{ide.networkOrigin?.chainId ?? networkName(ide.networkUrl)}</dd>
          <dt>Account</dt>
          <dd>{ide.walletAccount ? <span className="mono">{shortId(ide.walletAccount)}</span> : "Not connected"}</dd>
        </dl>
        <button
          type="submit"
          className={`button button-large ${step.kind === "deploy" ? "button-seal" : "button-ink"}`}
          disabled={ide.busy || WAITING.has(step.kind)}
        >
          {stepLabel(step, name)}
        </button>
        {deployment && <Progress key={deployment.status} state={deployment} />}
      </form>

      {methods && methods.exports.length > 0 && (
        <section className="outline">
          <h2>Functions others can call</h2>
          <ul>
            {methods.exports.map((method) => (
              <li key={method.name}>
                <button type="button" onClick={() => props.onShowFunction(method.name)} title="Show in the source">
                  <code><b>{method.name}</b>{signature(method.params.map((param) => param.name))}</code>
                  <Code size={13} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
