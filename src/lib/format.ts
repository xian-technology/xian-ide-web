/** An account or transaction hash short enough to read at a glance. */
export function shortId(id: string): string {
  return `${id.slice(0, 6)}…${id.slice(-4)}`;
}
