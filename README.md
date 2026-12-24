# xian-ide-web

`xian-ide-web` is the browser-based IDE for Xian smart contracts. It pairs
the Monaco editor with a Xian-specific theme, compiler-backed diagnostics,
contract templates, the JS client, and the Xian wallet so
contract authors can read, edit, check, simulate, deploy, and execute
contract calls without leaving the browser.

The app is a Vite + React + TypeScript single-page app. It is
self-contained and uses the shared `@xian-tech/client` package from the
sibling `../xian-js` checkout for local development, plus the wallet
connection of `@xian-tech/web-kit`.

## Browser Flow

```mermaid
flowchart LR
  Author["Contract author"] --> Editor["Monaco editor"]
  Editor --> Compiler["@xian-tech/compiler WASM"]
  Compiler --> Diagnostics["Compiler diagnostics"]
  Editor --> Simulator["Readonly calls and simulation"]
  Editor --> Wallet["Injected wallet provider"]
  Compiler --> Wallet
  Diagnostics --> Editor
  Wallet --> Node["Xian node"]
  Templates["Contract templates"] --> Editor
  Client["@xian-tech/client"] --> Simulator
  Simulator --> Node
```

## Quick Start

Keep `xian-js` next to this checkout. The dev, build and test commands build
the shared client automatically. npm installs the prebuilt
`@xian-tech/compiler` WASM package from the registry.

```bash
npm ci --prefix ../xian-js
npm ci
npm run dev          # local dev server
npm run build        # shared client + tsc + vite production build
npm run lint         # ESLint
npm run test         # Vitest integration tests
npm run preview      # serve the production build locally
```

The IDE builds and simulates contracts for the fresh-chain `xian_vm_v2`
profile. Enter integer and decimal arguments as text (for example
`9007199254740993` or `0.0125`). Typed fields and numeric literals inside JSON
arguments preserve their source digits when constructing wallet requests.

Open the printed URL in a browser. Start a draft from a template, or open a
deployed contract by name. Connect a Xian wallet, as
browser extension or on your phone through WalletConnect, to deploy contracts
and send signed contract calls.

The panel on the right follows the open contract:

- **A draft** shows what a deployment will use: the name on the network, the
  constructor arguments, the network and the account. One button names the next
  step, such as **Show the problem**, **Connect wallet** or **Deploy**. The
  compiler checks the draft whenever typing pauses.
- **A deployed contract** shows its functions, to simulate or send, and its
  state. The result appears under the function that was called.

The name on the network starts as `con_` plus the draft's filename stem,
because the chain only accepts user contracts whose name starts with `con_`.
You can edit it without renaming the draft.

`⌘K` (`Ctrl+K`) searches commands, drafts and contract names. `⌘⇧D` takes the
draft's next step and `⌘⇧L` shows its problems.

The wallet must support sender binding so a signed call uses the account
shown in the IDE and used for simulation.

A contract opened from a node stays in the sidebar as a read-only copy with its
chain ID and RPC endpoint. It can be called only while the selected endpoint and
chain ID match. Otherwise the panel offers to switch to its network, or to open
the contract of the same name on the selected one. A saved copy with no recorded
network stays readable. **Edit a copy** turns any of them into a draft.

## Principles

- **Browser-native authoring.** The full author loop — edit, check,
  simulate, and submit contract calls — runs in the browser. There is no
  server-side component owned by this repo.
- **Local editor assets.** Monaco and its worker are bundled with the app;
  loading the editor does not execute code from a third-party CDN.
- **Deployment submits source.** The IDE submits contract source to
  `submission.submit_contract` and lets the wallet client estimate chi unless
  an explicit chi value is supplied by the caller. Nodes compile submitted
  source and persist canonical IR.
- **Compiler diagnostics are shared.** The Rust/WASM compiler package is the
  same compiler core used by the IDE, JS SDK, Python SDK, and CLI. The IDE
  renders the compiler's structured diagnostics directly in Monaco. The
  architecture is tracked in
  [Rust compiler core](https://github.com/xian-technology/xian-contracting/blob/main/docs/RUST_COMPILER_CORE.md).
- **The wallet signs.** `@xian-tech/web-kit` connects the browser extension or
  a wallet on the phone (WalletConnect). The IDE never holds private keys.
  `VITE_WALLETCONNECT_PROJECT_ID` replaces the shared Xian project ID at build
  time; set it empty to offer only the extension.
- **Red means a signature.** The seal colour marks the actions that sign
  something on-chain and nothing else, so errors use a different colour.
- **Templates are starting points.** Contract templates live in
  `src/lib/contract-templates.ts` and are exposed in the editor as
  starter content; they are not a contract registry.
- **Shared client layer.** The IDE routes node reads, readonly calls, and
  simulations through `@xian-tech/client` instead of maintaining a separate
  RPC parser.

## Key Directories

- `src/` — application code:
  - `App.tsx`, `main.tsx` — root component, which arranges the parts, and Vite
    entry.
  - `components/` — sidebar, panels, drawer, dialogs and controls.
  - `editor/` — Monaco, its themes and the diagnostic marks.
  - `hooks/` — one hook per concern; `useIDE` composes them.
  - `lib/` — integration layer:
    - `xian-client.ts` — `@xian-tech/client` setup and helpers.
    - `compiler.ts`, `compiler-client.ts`, `deployment.ts` — WASM diagnostics,
      artifact inspection, and source-backed contract deployment.
    - `wallet.ts` — wallet connection and transaction flow.
    - `contract-check.ts`, `contract-names.ts`, `next-step.ts` — what a draft
      still needs before it can be deployed.
    - `contract-templates.ts` — starter contract templates.
  - `styles/` — design tokens (`tokens.css`), controls, shell and panels.
- `public/` — icon and the self-hosted Archivo and JetBrains Mono fonts.
- `index.html` — Vite HTML entrypoint.
- `vite.config.ts`, `tsconfig*.json`, `eslint.config.js` — build, type,
  and lint configuration.

## Validation

```bash
npm ci --prefix ../xian-js
npm ci
npm run test
npm run lint         # ESLint
npm run build        # tsc -b && vite build (also runs the typecheck)
```

The IDE has no server side and no diagnostics service to configure. Functional
validation includes Vitest coverage for
diagnostics/compile/deploy payloads, page tests (`src/App.test.tsx`) that work
the whole app against a scripted node and wallet, the Vite production build, and interactive
testing in a browser with a Xian wallet installed.

## Related Docs

- [`../xian-js/README.md`](../xian-js/README.md) — JS / TS SDK and provider contract
- [`../xian-wallet-browser/README.md`](../xian-wallet-browser/README.md) — browser wallet this IDE connects to

## Static Hosting

Build with optional `VITE_XIAN_RPC_URL` and `VITE_XIAN_NETWORK_LABEL`
environment variables to select a deployment-specific default RPC and named
network preset. Without these values, the default remains
`http://127.0.0.1:26657`. A saved browser network selection takes precedence;
the configured preset remains available in Network settings.

Serve `dist/` over HTTPS, preserving the emitted WASM assets and falling back
to `index.html` for SPA routes. The RPC must be reachable from the browser over
HTTPS and allow the site's origin if hosted separately. Build-time settings
are public and must never contain credentials. Users must select the same
network in their wallet before signing transactions.
