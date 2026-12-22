import { useState } from "react";

import type { IDE } from "../hooks/useIDE";
import { NETWORK_PRESETS, normalizeRpcUrl } from "../lib/network";
import { Dialog } from "./Dialog";

const STATUS_TEXT = { connecting: "Connecting…", offline: "This endpoint does not answer." } as const;

export function NetworkDialog({ ide, onClose }: { ide: IDE; onClose: () => void }) {
  const [url, setUrl] = useState(ide.networkUrl);
  const { networkStatus, networkOrigin } = ide;
  const selected = normalizeRpcUrl(url) === ide.networkUrl;
  return (
    <Dialog label="Network" onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); ide.changeNetwork(url); }}>
        <h2>Network</h2>
        <p className="network-status">
          <span className={`dot dot-${networkStatus}`} aria-hidden="true" />
          {networkOrigin ? <>Connected to <strong>{networkOrigin.chainId}</strong></> : STATUS_TEXT[networkStatus === "offline" ? "offline" : "connecting"]}
        </p>
        <div className="choices" role="group" aria-label="Saved networks">
          {NETWORK_PRESETS.map((preset) => (
            <button key={preset.url} type="button" aria-pressed={normalizeRpcUrl(url) === preset.url} onClick={() => setUrl(preset.url)}>
              <strong>{preset.name}</strong> <span className="mono">{preset.url}</span>
            </button>
          ))}
        </div>
        <div className="field">
          <label htmlFor="rpc-url">RPC endpoint</label>
          <input id="rpc-url" className="input mono" type="url" required autoFocus value={url} spellCheck={false}
            onChange={(event) => setUrl(event.target.value)} />
        </div>
        <p className="hint">Select the same network in your wallet before you sign.</p>
        <div className="actions">
          <button type="button" className="button" onClick={onClose}>Close</button>
          <button type="submit" className="button button-ink" disabled={selected && networkStatus === "connecting"}>
            {selected ? "Reconnect" : "Connect"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
