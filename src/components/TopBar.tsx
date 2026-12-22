import { ChevronDown, LogOut, Moon, PanelLeft, PanelRight, Search, Sun, Wallet } from "lucide-react";

import type { IDE } from "../hooks/useIDE";
import type { Layout } from "../hooks/useLayout";
import type { Theme } from "../hooks/useTheme";
import { shortId } from "../lib/format";
import { networkName } from "../lib/network";
import { MOD } from "../lib/platform";
import { CopyButton } from "./CopyButton";
import { Seal } from "./Seal";

interface Props {
  ide: IDE;
  layout: Layout;
  theme: Theme;
  onToggleTheme: () => void;
  onOpenCommands: () => void;
  onOpenNetwork: () => void;
  onConnectWallet: () => void;
  onHome: () => void;
}

const NETWORK_STATUS = { connecting: "connecting", online: "connected", offline: "not reachable" } as const;

function WalletControl({ ide, onConnectWallet }: Pick<Props, "ide" | "onConnectWallet">) {
  if (!ide.walletAccount) {
    return (
      <button type="button" className="button" onClick={onConnectWallet}>
        <Wallet size={14} aria-hidden="true" /> <span>Connect wallet</span>
      </button>
    );
  }
  return (
    <>
      <button type="button" className="button" popoverTarget="wallet-menu" aria-label={`Wallet ${ide.walletAccount}`}>
        <Wallet size={14} aria-hidden="true" />
        <span className="mono">{shortId(ide.walletAccount)}</span>
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      <div id="wallet-menu" className="menu" popover="auto">
        <p className="menu-account"><span className="mono">{ide.walletAccount}</span>
          <CopyButton text={ide.walletAccount} label="Copy address" /></p>
        <button type="button" className="menu-item" onClick={ide.disconnectWallet}>
          <LogOut size={14} aria-hidden="true" /> Disconnect
        </button>
      </div>
    </>
  );
}

export function TopBar(props: Props) {
  const { ide, layout, theme } = props;
  const ThemeIcon = theme === "dark" ? Sun : Moon;
  const network = networkName(ide.networkUrl);
  return (
    <header className="topbar">
      <div className="topbar-side">
        <button
          type="button"
          className="icon-button desktop-only"
          aria-label="Contracts"
          title="Show or hide your contracts"
          aria-pressed={layout.sidebarOpen}
          onClick={() => layout.setSidebarOpen((open) => !open)}
        >
          <PanelLeft size={16} aria-hidden="true" />
        </button>
        <button type="button" className="brand" onClick={props.onHome} title="Start page">
          <Seal size={22} /> <span>Xian IDE</span>
        </button>
      </div>

      <button type="button" className="command-button" onClick={props.onOpenCommands} aria-label="Search commands and contracts">
        <Search size={14} aria-hidden="true" />
        <span className="command-button-text">Search commands and contracts</span>
        <kbd>{MOD}K</kbd>
      </button>

      <div className="topbar-side topbar-end">
        <button
          type="button"
          className="button"
          onClick={props.onOpenNetwork}
          title={ide.networkUrl}
          aria-label={`Network ${network}, ${NETWORK_STATUS[ide.networkStatus]}. Change network.`}
        >
          <span className={`dot dot-${ide.networkStatus}`} aria-hidden="true" />
          <span>{network}</span>
        </button>
        <WalletControl ide={ide} onConnectWallet={props.onConnectWallet} />
        <button
          type="button"
          className="icon-button desktop-only"
          onClick={props.onToggleTheme}
          aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
          title={theme === "dark" ? "Use light theme" : "Use dark theme"}
        >
          <ThemeIcon key={theme} className="turn-in" size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-button desktop-only"
          aria-label="Contract panel"
          title="Show or hide the contract panel"
          aria-pressed={layout.panelOpen}
          disabled={!ide.activeFile}
          onClick={() => layout.setPanelOpen((open) => !open)}
        >
          <PanelRight size={16} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
