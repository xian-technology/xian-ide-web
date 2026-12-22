import type { KeyboardEvent, ReactNode } from "react";

export interface Tab<Id extends string> { id: Id; label: string; badge?: ReactNode }

interface Props<Id extends string> {
  label: string;
  tabs: readonly Tab<Id>[];
  selected: Id | null;
  onSelect: (id: Id) => void;
}

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

export function Tabs<Id extends string>({ label, tabs, selected, onSelect }: Props<Id>) {
  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = STEPS[event.key];
    if (!step) return;
    const buttons = [...event.currentTarget.querySelectorAll("button")];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(current + step + buttons.length) % buttons.length]?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={moveFocus}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          className="tab"
          aria-selected={tab.id === selected}
          onClick={() => onSelect(tab.id)}
        >
          {tab.label}{tab.badge}
        </button>
      ))}
    </div>
  );
}
