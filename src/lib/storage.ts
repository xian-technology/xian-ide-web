/** Browser storage that behaves as empty when it is blocked or full. */
export function readStored(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : parseStored(raw);
  } catch {
    return null;
  }
}

/** Earlier versions stored text values without JSON quotes. */
function parseStored(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export function writeStored(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage may be blocked or full */ }
}
