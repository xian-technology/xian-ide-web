# xian-ide-web

`xian-ide-web` is the browser-based IDE for Xian smart contracts. It pairs
the Monaco editor with a Xian-specific theme, compiler-backed diagnostics,
contract templates, the JS client, and the injected wallet provider so
contract authors can read, edit, check, simulate, deploy, and execute
contract calls without leaving the browser.

The app is a Vite + React + TypeScript single-page app. It is
self-contained and uses the shared `@xian-tech/client` package from the
sibling `../xian-js` checkout for local development, plus the injected
wallet provider package.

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

`npm run build:compiler` requires `wasm-pack` and Rust 1.98 or newer on `PATH`.
Install the `wasm32-unknown-unknown` target for that toolchain.

```bash
npm install
npm run build:client   # builds ../xian-js shared client dist
npm run build:compiler
npm run dev          # local dev server
npm run build        # shared client + compiler + tsc + vite production build
npm run lint         # ESLint
npm run test         # Vitest integration tests
npm run preview      # serve the production build locally
```

The IDE builds and simulates contracts for the fresh-chain `xian_vm_v2`
profile. Enter integer and decimal arguments as text (for example
`9007199254740993` or `0.0125`). Typed fields and numeric literals inside JSON
arguments preserve their source digits when constructing wallet requests.

Open the printed URL in a browser. Connect a Xian wallet through the
injected provider to deploy contracts and execute signed contract calls.
The **Deploy Contract** name starts with the draft's filename stem. You can
edit the deployment name without renaming the draft.
The wallet must support sender binding so a signed call uses the account
shown in the IDE and used for simulation.

When you load a contract from a node, its source stays in a read-only tab with
the original chain label and RPC endpoint. The explorer uses that tab only
when the selected endpoint and chain ID match. Choose **Reopen on selected
network** to load a separate tab. Previously saved source with no origin
remains readable and can be reopened the same way.

## Principles

- **Browser-native authoring.** The full author loop — edit, check,
  simulate, and submit contract calls — runs in the browser. There is no
  server-side component owned by this repo.
- **Local editor assets.** Monaco and its worker are bundled with the app;
  loading the editor does not execute code from a third-party CDN.
- **Deployment submits source.** The IDE submits contract source to
  `submission.submit_contract` and lets the wallet client estimate chi unless
  an explicit chi value is supplied by the caller. Nodes compile submitted
  source and persist canonical IR. The editor shortcut and sidebar both open
  the typed constructor form when the compiled contract takes arguments.
- **Compiler diagnostics are shared.** The Rust/WASM compiler package is the
  same compiler core used by the IDE, JS SDK, Python SDK, and CLI. The IDE
  renders the compiler's structured diagnostics directly in Monaco. The
  architecture is tracked in
  `../xian-contracting/docs/RUST_COMPILER_CORE.md`.
- **Wallet via injected provider.** Transaction signing uses
  `@xian-tech/provider`'s injected-wallet discovery and the user's
  installed Xian wallet. The IDE never holds private keys.
- **Templates are starting points.** Contract templates live in
  `src/lib/contract-templates.ts` and are exposed in the editor as
  starter content; they are not a contract registry.
- **Shared client layer.** The IDE routes node reads, readonly calls, and
  simulations through `@xian-tech/client` instead of maintaining a separate
  RPC parser.

## Key Directories

- `src/` — application code:
  - `App.tsx`, `main.tsx` — root component (including the IDE layout, panels,
    and terminal UI) and Vite entry.
  - `hooks/` — custom React hooks (e.g. `useIDE`).
  - `lib/` — integration layer:
    - `xian-client.ts` — `@xian-tech/client` setup and helpers.
    - `compiler.ts`, `compiler-client.ts`, `deployment.ts` — WASM diagnostics,
      artifact inspection, and source-backed contract deployment.
    - `wallet.ts` — injected-provider connection and transaction flow.
    - `contract-templates.ts` — starter contract templates.
  - `styles/`, `assets/` — Monaco theme, CSS, and static assets.
- `public/` — static assets served as-is.
- `index.html` — Vite HTML entrypoint.
- `vite.config.ts`, `tsconfig*.json`, `eslint.config.js` — build, type,
  and lint configuration.

## Validation

```bash
npm install
npm run build:client
npm run build:compiler
npm run test
npm run lint         # ESLint
npm run build        # tsc -b && vite build (also runs the typecheck)
```

The IDE has no server side and no diagnostics service to configure. Functional
validation is the WASM compiler build, Vitest coverage for
diagnostics/compile/deploy payloads, the Vite production build, and interactive
testing in a browser with a Xian wallet installed.

## Related Docs

- [`../xian-js/README.md`](../xian-js/README.md) — JS / TS SDK and provider contract
- [`../xian-wallet-browser/README.md`](../xian-wallet-browser/README.md) — browser wallet that this IDE talks to via the injected provider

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
