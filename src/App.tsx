import { useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";

import { CommandPalette } from "./components/CommandPalette";
import { ContractPanel } from "./components/ContractPanel";
import { DeployPanel } from "./components/DeployPanel";
import { Drawer } from "./components/Drawer";
import { EditorHeader } from "./components/EditorHeader";
import { MobileNav } from "./components/MobileNav";
import { NetworkDialog } from "./components/NetworkDialog";
import { Resizer } from "./components/Resizer";
import { Sidebar } from "./components/Sidebar";
import { StartPage } from "./components/StartPage";
import { Toasts } from "./components/Toasts";
import { TopBar } from "./components/TopBar";
import { ContractEditor, type CodeEditor } from "./editor/ContractEditor";
import { useIDE } from "./hooks/useIDE";
import { DRAWER, PANEL, SIDEBAR, useLayout, type DrawerTab } from "./hooks/useLayout";
import { useShortcuts } from "./hooks/useShortcuts";
import { useTheme } from "./hooks/useTheme";
import { useToasts } from "./hooks/useToasts";
import type { MethodArgInputs } from "./lib/contract-args";
import { definitionLine } from "./lib/contract-check";
import { copyFileName } from "./lib/contract-names";
import { EMPTY_FORM, type ConstructorForm } from "./lib/deployment";
import { commandsFor, type CommandActions } from "./lib/ide-commands";
import { isWalletAvailable } from "./lib/wallet";
import "./styles/tokens.css";
import "./styles/controls.css";
import "./styles/shell.css";
import "./styles/panels.css";

const WALLET_URL = "https://docs.xian.technology/tools/xian-wallet-browser";
const NO_DIAGNOSTICS: never[] = [];

export default function App() {
  const ide = useIDE();
  const layout = useLayout();
  const { theme, toggleTheme } = useTheme();
  const { toasts, showToast, dismiss, dismissErrors } = useToasts();
  const [dialog, setDialog] = useState<"commands" | "network" | null>(null);
  const [forms, setForms] = useState<Record<string, ConstructorForm>>({});
  const [callInputs, setCallInputs] = useState<MethodArgInputs>({});
  const editorRef = useRef<CodeEditor | null>(null);
  const deployFormRef = useRef<HTMLFormElement>(null);
  const [setEditor] = useState(() => (codeEditor: CodeEditor | null) => { editorRef.current = codeEditor; });

  const { activeFile, loadContract } = ide;
  const { mobile, mobileView, setMobileView, drawerTab } = layout;

  const showCode = () => setMobileView("code");
  const goHome = () => { ide.setActiveFileId(null); showCode(); };
  const selectFile = (id: string) => { ide.setActiveFileId(id); showCode(); };
  const showProblems = () => { layout.setDrawerTab("problems"); setMobileView("drawer"); };
  const showPanel = () => { layout.setPanelOpen(true); setMobileView("panel"); };
  const chooseNetwork = () => setDialog("network");

  const removeFile = (id: string) => {
    const closed = ide.closeFile(id);
    if (!closed) return;
    showToast({
      tone: "info",
      message: `${closed.file.name} removed`,
      action: { label: "Undo", run: () => ide.restoreFile(closed) },
    });
  };

  const connectWallet = async () => {
    dismissErrors();
    const installed = isWalletAvailable();
    const outcome = await ide.connectWallet();
    if (outcome.ok) return;
    showToast({
      tone: "error",
      message: installed ? outcome.message : "No Xian wallet found in this browser.",
      action: installed ? undefined : { label: "Get the wallet", run: () => window.open(WALLET_URL, "_blank", "noreferrer") },
    });
  };

  const openContract = async (name: string) => {
    const outcome = await loadContract(name);
    if (outcome.ok) showPanel();
    else showToast({ tone: "error", message: outcome.message });
  };

  const showLine = (line: number, column = 1) => {
    showCode();
    requestAnimationFrame(() => {
      editorRef.current?.setPosition({ lineNumber: line, column });
      editorRef.current?.revealLineInCenter(line);
      editorRef.current?.focus();
    });
  };
  const showFunction = (name: string) => {
    const line = activeFile && definitionLine(activeFile.code, name);
    if (line) showLine(line);
  };

  /** Take the deploy form's next step, with what it will use in view. */
  const submitDeployForm = () => {
    flushSync(showPanel);
    deployFormRef.current?.requestSubmit();
  };
  const readState = (key: string) => {
    layout.setDrawerTab("activity");
    setMobileView("drawer");
    void ide.queryState(key);
  };

  const createDraft = (name: string, code: string) => { ide.createDraft(name, code); showCode(); };
  const actions: CommandActions = {
    deploy: submitDeployForm,
    showProblems,
    selectFile,
    createDraft,
    connectWallet: () => void connectWallet(),
    disconnectWallet: ide.disconnectWallet,
    chooseNetwork,
    toggleTheme,
    openContract: (name) => void openContract(name),
    readState,
  };
  useShortcuts({
    k: () => setDialog("commands"),
    "shift+d": () => { if (activeFile && !activeFile.fromChain) submitDeployForm(); },
    "shift+l": showProblems,
  });

  const shown = {
    sidebar: mobile ? mobileView === "files" : layout.sidebarOpen,
    panel: activeFile !== null && (mobile ? mobileView === "panel" : layout.panelOpen),
  };
  const drawerShown = mobile ? drawerTab ?? "problems" : drawerTab;
  const changeDrawerTab = (tab: DrawerTab | null) => {
    if (tab !== null || !mobile) layout.setDrawerTab(tab);
  };
  const sizes = {
    "--sidebar-width": `${layout.sidebarWidth}px`,
    "--panel-width": `${layout.panelWidth}px`,
    "--drawer-height": `${layout.drawerHeight}px`,
  } as CSSProperties;

  return (
    <div className="app" style={sizes} data-view={mobileView} data-sidebar={shown.sidebar} data-panel={shown.panel} data-drawer={drawerShown !== null}>
      <TopBar
        ide={ide}
        layout={layout}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenCommands={() => setDialog("commands")}
        onOpenNetwork={chooseNetwork}
        onConnectWallet={actions.connectWallet}
        onHome={goHome}
      />

      <div className="workspace">
        <div className="sidebar" inert={!shown.sidebar}>
          <Sidebar ide={ide} onSelect={selectFile} onNew={goHome} onClose={removeFile} onOpened={showCode} />
          <Resizer label="Resize contracts" axis="x" direction={1} size={layout.sidebarWidth} limits={SIDEBAR} onResize={layout.setSidebarWidth} />
        </div>

        <main className="center">
          <div className="code">
            {activeFile ? (
              <>
                <EditorHeader
                  ide={ide}
                  file={activeFile}
                  onShowProblems={showProblems}
                  onEditCopy={() => ide.createDraft(copyFileName(activeFile.name), activeFile.code)}
                />
                <div className="editor">
                  <ContractEditor
                    file={activeFile}
                    theme={theme}
                    diagnostics={ide.check?.diagnostics ?? NO_DIAGNOSTICS}
                    onChange={(code) => ide.updateDraft(activeFile.id, { code })}
                    onReady={setEditor}
                  />
                </div>
              </>
            ) : <StartPage ide={ide} onOpened={showCode} />}
          </div>
          <section className="drawer" aria-label="Problems and activity">
            <Resizer label="Resize drawer" axis="y" direction={-1} size={layout.drawerHeight} limits={DRAWER} onResize={layout.setDrawerHeight} />
            <Drawer ide={ide} tab={drawerShown} onTabChange={changeDrawerTab} onShowProblem={({ line, col }) => showLine(line, col)} />
          </section>
        </main>

        <aside className="panel" inert={!shown.panel} aria-label="Contract panel">
          <Resizer label="Resize contract panel" axis="x" direction={-1} size={layout.panelWidth} limits={PANEL} onResize={layout.setPanelWidth} />
          {activeFile && (
            <div className="panel-inner" key={activeFile.id}>
              {activeFile.fromChain ? (
                <ContractPanel
                  ide={ide}
                  file={activeFile}
                  inputs={callInputs}
                  onInputsChange={setCallInputs}
                  onConnectWallet={actions.connectWallet}
                  onShowFunction={showFunction}
                />
              ) : (
                <DeployPanel
                  ide={ide}
                  file={activeFile}
                  form={forms[activeFile.id] ?? EMPTY_FORM}
                  onFormChange={(form) => setForms((current) => ({ ...current, [activeFile.id]: form }))}
                  formRef={deployFormRef}
                  onShowProblems={showProblems}
                  onChooseNetwork={chooseNetwork}
                  onConnectWallet={actions.connectWallet}
                  onOpenDeployed={actions.openContract}
                  onShowFunction={showFunction}
                />
              )}
            </div>
          )}
        </aside>
      </div>

      <MobileNav activeFile={activeFile} view={mobileView} onSelect={setMobileView} />

      {dialog === "commands" && (
        <CommandPalette
          commandsFor={(query) => commandsFor(query, {
            files: ide.files, activeFile, walletConnected: ide.walletAccount !== null, theme, actions,
          })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "network" && <NetworkDialog ide={ide} onClose={() => setDialog(null)} />}
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
