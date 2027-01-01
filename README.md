# xian-ide-web

[![CI](https://github.com/xian-technology/xian-ide-web/actions/workflows/validate.yml/badge.svg)](https://github.com/xian-technology/xian-ide-web/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

`xian-ide-web` is the browser IDE for Xian smart contracts. Contract authors write,
check, simulate and deploy contracts, and call contracts that are already on a
network, without installing anything besides a wallet.

It is a Vite, React and TypeScript single-page app with no server side. The
[user guide](https://docs.xian.technology/tools/ide) walks through a deployment. To
try contracts without a node or wallet, use the
[playground](https://github.com/xian-technology/xian-playground-web).

## Overview

```mermaid
flowchart LR
  Author["Contract author"] --> Editor["Monaco editor"]
  Templates["Contract templates"] --> Editor
  Editor --> Compiler["@xian-tech/compiler WASM"]
  Compiler --> Diagnostics["Compiler diagnostics"]
  Diagnostics --> Editor
  Editor --> Simulator["Readonly calls and simulation"]
  Client["@xian-tech/client"] --> Simulator
  Simulator --> Node["Xian node"]
  Editor --> Wallet["Xian wallet"]
  Wallet --> Node
```

The compiler in the browser is the same Rust core that the node, the SDKs and the
CLI use. The packages for node access, wallet connection and the compiler come from
[`xian-js`](https://github.com/xian-technology/xian-js) and
[`xian-contracting`](https://github.com/xian-technology/xian-contracting).

## Quick Start

You need Node.js and a sibling checkout of
[`xian-js`](https://github.com/xian-technology/xian-js). The dev, build and test
commands build the shared client on their own, and npm installs the prebuilt
compiler.

```bash
npm ci --prefix ../xian-js
npm ci
npm run dev          # local dev server
```

Open the printed URL. Start a draft from a template, or open a deployed contract by
name. To deploy and send signed calls, connect a Xian wallet, as a browser extension
or on your phone through WalletConnect.

## Using the IDE

The panel on the right follows the open contract:

- **A draft** shows what a deployment will use: the name on the network, the
  constructor arguments, the network and the account. One button names the next step,
  such as **Show the problem**, **Connect wallet** or **Deploy**. The compiler checks
  the draft whenever typing pauses.
- **A deployed contract** shows its functions, to simulate or send, and its state. The
  result appears under the function that was called. Editing an argument or
  switching accounts hides the old simulation. Sent transactions stay visible.
  Looking up a state key again reads its latest value from the node.

| Shortcut | Action |
| --- | --- |
| `⌘K` or `Ctrl+K` | search commands, drafts and contract names |
| `⌘⇧D` | take the draft's next step |
| `⌘⇧L` | show the draft's problems |

**Contract names.** The name on the network starts as `con_` plus the draft's filename
stem, because the chain only accepts user contracts whose name starts with `con_`. You
can edit it without renaming the draft.

**Arguments.** Contracts are built and simulated for `xian_vm_v2`. Enter integers and
decimals as text, for example `9007199254740993` or `0.0125`. Typed fields and numbers
inside JSON keep their digits.

**Contracts from a node** stay in the sidebar as read-only copies with their chain ID
and RPC endpoint. A copy can be called only while the selected endpoint and chain ID
match. Otherwise the panel offers to switch to its network, or to open the contract of
the same name on the selected one. A copy with no recorded network stays readable.
**Edit a copy** turns any of them into a draft.

**The wallet** must support sender binding, so that a signed call uses the account that
the IDE shows and simulates with.

## Configuration

These are build-time variables. They are public, so never put credentials in them.

| Variable | Default | Meaning |
| --- | --- | --- |
| `VITE_XIAN_RPC_URL` | `http://127.0.0.1:26657` | default RPC of the deployment |
| `VITE_XIAN_NETWORK_LABEL` | unset | name of the network preset |
| `VITE_WALLETCONNECT_PROJECT_ID` | the shared Xian project | WalletConnect project; empty offers only the extension |

A network that the user saved in the browser takes precedence. The configured preset
stays available in the network settings.

## Hosting

Run `npm run build` and serve `dist/` over HTTPS, with the emitted WASM files and a
fallback to `index.html`. The RPC must be reachable from the browser over HTTPS and
allow the site's origin if it is hosted elsewhere. Users must select the same network
in their wallet before they sign.

Send the security headers with every page, so that it runs only its own scripts and no
other site can put it into a frame. Netlify and Cloudflare Pages read them from
`dist/_headers`; for nginx, include `nginx.conf` in the `server` block.

## Principles

- **Everything runs in the browser.** This repo owns no server component.
- **Local editor assets.** Monaco and its worker are bundled. Loading the editor does
  not run code from a third-party CDN.
- **Deployment submits source.** The IDE sends source to `submission.submit_contract`,
  and nodes compile it. The wallet estimates the chi unless the user sets a value.
- **One compiler.** Diagnostics come straight from the shared
  [Rust compiler core](https://github.com/xian-technology/xian-contracting/blob/main/docs/RUST_COMPILER_CORE.md).
- **The wallet signs.** The IDE never holds private keys.
- **Red means a signature.** The seal colour marks the actions that sign something
  on-chain and nothing else, so errors use a different colour.
- **Templates are starting points.** They are not a contract registry.
- **Shared client layer.** Node reads and simulations go through `@xian-tech/client`,
  not a second RPC parser.

## Key Directories

- `src/App.tsx`, `src/main.tsx` — root component and Vite entry
- `src/components/` — sidebar, panels, drawer, dialogs and controls
- `src/editor/` — Monaco, its themes and the diagnostic marks
- `src/hooks/` — one hook per concern; `useIDE` composes them
- `src/lib/` — the integration layer
  - `xian-client.ts` — `@xian-tech/client` setup and helpers
  - `compiler.ts`, `compiler-client.ts`, `deployment.ts` — diagnostics, artifacts and
    deployment
  - `wallet.ts` — wallet connection and transaction flow
  - `contract-check.ts`, `contract-names.ts`, `next-step.ts` — what a draft needs before
    it can be deployed
  - `contract-templates.ts` — starter contracts
- `src/styles/` — design tokens, controls, shell and panels
- `public/` — icon and the self-hosted fonts

## Validation

```bash
npm ci --prefix ../xian-js
npm ci
npm run lint         # ESLint
npm run test         # Vitest
npm run build        # shared client, type check and production build
npm run preview      # serve the build locally
```

The page tests in `src/App.test.tsx` work the whole app against a scripted node and
wallet. For a visible change, also try it in a browser with a wallet installed.

## Related Docs

- [AGENTS.md](AGENTS.md) — guidance for AI agents and contributors
- [src/README.md](src/README.md) — how the source is organized
- [IDE user guide](https://docs.xian.technology/tools/ide)
- [`xian-js`](https://github.com/xian-technology/xian-js) — SDK and wallet connection
- [`xian-wallet-browser`](https://github.com/xian-technology/xian-wallet-browser) — the browser wallet

## License

MIT, see [LICENSE](LICENSE).
