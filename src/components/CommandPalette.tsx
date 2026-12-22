import { useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";

import type { IdeCommand } from "../lib/ide-commands";
import { Dialog } from "./Dialog";

interface Props {
  commandsFor: (query: string) => IdeCommand[];
  onClose: () => void;
}

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

export function CommandPalette({ commandsFor, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const shown = commandsFor(query);

  const run = (command: IdeCommand | undefined) => {
    if (!command) return;
    onClose();
    command.run();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEPS[event.key];
    if (step && shown.length > 0) {
      event.preventDefault();
      const next = (selected + step + shown.length) % shown.length;
      setSelected(next);
      document.getElementById(`command-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(shown[selected]);
    }
  };

  return (
    <Dialog label="Commands" className="palette" onClose={onClose}>
      <div className="palette-input">
        <Search size={16} aria-hidden="true" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="command-list"
          aria-activedescendant={shown.length > 0 ? `command-${selected}` : undefined}
          aria-label="Search commands and contracts"
          placeholder="Run a command, or type a contract name"
          value={query}
          spellCheck={false}
          onChange={(event) => { setQuery(event.target.value); setSelected(0); }}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul id="command-list" role="listbox" aria-label="Commands">
        {shown.map((command, index) => (
          <li
            key={command.id}
            id={`command-${index}`}
            role="option"
            aria-selected={index === selected}
            onMouseMove={() => setSelected(index)}
            onClick={() => run(command)}
          >
            <span>{command.label}</span>
            <span className="command-group">{command.group}</span>
            {command.shortcut && <kbd>{command.shortcut}</kbd>}
          </li>
        ))}
        {shown.length === 0 && <li className="hint" role="presentation">Nothing matches. Type a contract name such as con_token to open it.</li>}
      </ul>
    </Dialog>
  );
}
