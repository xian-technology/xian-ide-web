# src

## Purpose

This folder contains the browser IDE application: the Monaco-based editor
shell plus the integration layer for compiling, deploying, and calling
contracts.

## Contents

- `App.tsx`, `main.tsx` — root component, which arranges the parts and the
  dialogs, and the Vite entrypoint.
- `components/` — what is on the page. `DeployPanel` belongs to a draft and
  `ContractPanel` to a deployed contract.
- `editor/` — Monaco, its themes and the marks for diagnostics.
- `hooks/` — one hook per concern (files, network, wallet, check, deployments,
  calls, explorer, layout). `useIDE` composes the ones the panels share.
- `lib/` — integration layer and logic without React:
  - `compiler.ts`, `compiler-client.ts` — WASM compiler loading and
    diagnostics.
  - `deployment.ts` — source-backed `submission.submit_contract` payloads.
  - `wallet.ts` — injected-provider connection and transaction flow.
  - `xian-client.ts` — `@xian-tech/client` setup for reads and simulation.
  - `next-step.ts` — the one thing a draft needs next.
  - `ide-commands.ts` — what the command palette offers.
  - `contract-templates.ts` — starter contract templates.
- `styles/` — `tokens.css` holds colours, type and motion; the other files use
  them.

## Notes

- `deployment.ts` encodes the source-only deployment contract; compiler
  integration remains for diagnostics and artifact inspection.
- `App.test.tsx` works the page like a user, with a scripted node and wallet
  and a text field in place of Monaco.

## Next

- Start with `App.tsx` for the layout and `hooks/useIDE.ts` for the state.
