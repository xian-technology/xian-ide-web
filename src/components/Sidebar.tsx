import { useState, type DragEvent, type KeyboardEvent } from "react";
import { Cloud, FileCode2, Plus, X } from "lucide-react";

import type { FilePlacement } from "../hooks/useContractFiles";
import type { IDE } from "../hooks/useIDE";
import type { ContractFile } from "../lib/contract-files";
import { draftFileName } from "../lib/contract-names";
import { OpenContractForm } from "./OpenContractForm";

interface Props {
  ide: IDE;
  onSelect: (id: string) => void;
  onNew: () => void;
  onClose: (id: string) => void;
  onOpened: () => void;
}

interface Drag { sourceId: string; over: { id: string; placement: FilePlacement } | null }

function dropPlacement(event: DragEvent<HTMLElement>): FilePlacement {
  const { top, height } = event.currentTarget.getBoundingClientRect();
  return event.clientY > top + height / 2 ? "after" : "before";
}

function RenameInput({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const [value, setValue] = useState(name);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") onDone(draftFileName(value));
    if (event.key === "Escape") onDone(null);
  };
  return (
    <input
      className="input mono rename"
      aria-label={`Rename ${name}`}
      value={value}
      autoFocus
      onFocus={(event) => event.target.setSelectionRange(0, name.replace(/\.py$/, "").length)}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => onDone(draftFileName(value))}
    />
  );
}

function FileButton({ file, active, onSelect, onRename }: {
  file: ContractFile; active: boolean; onSelect: () => void; onRename: () => void;
}) {
  const Icon = file.fromChain ? Cloud : FileCode2;
  const rename = file.fromChain ? undefined : onRename;
  return (
    <button
      type="button"
      className="file-select"
      aria-current={active}
      title={file.fromChain ? file.origin?.rpcUrl : "Double-click or press F2 to rename"}
      onClick={onSelect}
      onDoubleClick={rename}
      onKeyDown={(event) => { if (event.key === "F2") rename?.(); }}
    >
      <Icon size={14} aria-hidden="true" />
      <span className="file-name">{file.name}</span>
      {file.fromChain && <span className="file-chain">{file.origin?.chainId ?? "Unknown network"}</span>}
    </button>
  );
}

/** Handlers that let a row be dragged and take a dropped one before or after itself. */
function dragHandlers(id: string, drag: Drag | null, setDrag: (drag: Drag | null) => void, reorder: IDE["reorderFile"]) {
  return {
    onDragStart: (event: DragEvent<HTMLElement>) => {
      event.dataTransfer.effectAllowed = "move";
      setDrag({ sourceId: id, over: null });
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!drag || drag.sourceId === id) return;
      event.preventDefault();
      const placement = dropPlacement(event);
      if (drag.over?.id !== id || drag.over.placement !== placement) setDrag({ ...drag, over: { id, placement } });
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      if (drag) reorder(drag.sourceId, id, dropPlacement(event));
      setDrag(null);
    },
    onDragEnd: () => setDrag(null),
  };
}

function FileRow({ ide, file, drag, setDrag, onSelect, onClose }: Pick<Props, "ide" | "onSelect" | "onClose"> & {
  file: ContractFile;
  drag: Drag | null;
  setDrag: (drag: Drag | null) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const active = ide.activeFile?.id === file.id;
  const finishRename = (name: string | null) => {
    setRenaming(false);
    if (name) ide.updateDraft(file.id, { name });
  };
  return (
    <li
      className="file"
      data-active={active}
      data-drop={drag?.over?.id === file.id ? drag.over.placement : undefined}
      data-dragging={drag?.sourceId === file.id}
      draggable={!renaming}
      {...dragHandlers(file.id, drag, setDrag, ide.reorderFile)}
    >
      {renaming
        ? <RenameInput name={file.name} onDone={finishRename} />
        : <FileButton file={file} active={active} onSelect={() => onSelect(file.id)} onRename={() => setRenaming(true)} />}
      <button type="button" className="icon-button file-close" aria-label={`Remove ${file.name}`} title="Remove" onClick={() => onClose(file.id)}>
        <X size={13} aria-hidden="true" />
      </button>
    </li>
  );
}

export function Sidebar({ ide, onSelect, onNew, onClose, onOpened }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const rows = (fromChain: boolean) => ide.files.filter((file) => file.fromChain === fromChain).map((file) => (
    <FileRow key={file.id} {...{ ide, file, drag, setDrag, onSelect, onClose }} />
  ));
  const drafts = rows(false);

  return (
    <nav className="sidebar-inner" aria-label="Contracts">
      <section>
        <div className="section-head">
          <h2>Drafts</h2>
          <button type="button" className="icon-button" onClick={onNew} aria-label="New draft" title="New draft">
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>
        {drafts.length > 0
          ? <ul className="files">{drafts}</ul>
          : <p className="hint">Contracts you write stay in this browser.</p>}
      </section>
      <section>
        <div className="section-head"><h2>On chain</h2></div>
        <OpenContractForm ide={ide} id="sidebar-open" onOpened={onOpened} />
        <ul className="files">{rows(true)}</ul>
      </section>
    </nav>
  );
}
