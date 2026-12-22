export interface SearchableCommand {
  id: string;
  group: string;
  label: string;
}

export function matchCommands<Command extends SearchableCommand>(
  commands: readonly Command[],
  query: string,
): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return commands.filter(({ group, label }) => {
    const text = `${group} ${label}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** What the typed text could name on the selected network. */
export function lookupsFor(query: string): { contract?: string; stateKey?: string } {
  const text = query.trim();
  if (/^[a-z][a-z0-9_]*$/.test(text)) return { contract: text };
  if (/^[a-z][a-z0-9_]*\.\S+$/.test(text)) return { stateKey: text };
  return {};
}
