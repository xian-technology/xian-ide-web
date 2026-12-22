import { Code2, Files, ListChecks, Rocket, Zap } from "lucide-react";

import type { MobileView } from "../hooks/useLayout";
import type { ContractFile } from "../lib/contract-files";

interface Props { activeFile: ContractFile | null; view: MobileView; onSelect: (view: MobileView) => void }

function viewsFor(file: ContractFile | null) {
  const files = { id: "files" as const, label: "Contracts", Icon: Files };
  const output = { id: "drawer" as const, label: "Output", Icon: ListChecks };
  if (!file) return [files, { id: "code" as const, label: "Start", Icon: Code2 }, output];
  const panel = file.fromChain ? { label: "Use", Icon: Zap } : { label: "Deploy", Icon: Rocket };
  return [files, { id: "code" as const, label: "Code", Icon: Code2 }, { id: "panel" as const, ...panel }, output];
}

/** On a phone, switches between the parts that sit side by side on a desktop. */
export function MobileNav({ activeFile, view, onSelect }: Props) {
  return (
    <nav className="mobile-nav" aria-label="Views">
      {viewsFor(activeFile).map(({ id, label, Icon }) => (
        <button key={id} type="button" aria-current={view === id} onClick={() => onSelect(id)}>
          <Icon size={18} aria-hidden="true" /> {label}
        </button>
      ))}
    </nav>
  );
}
