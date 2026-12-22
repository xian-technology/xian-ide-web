import { useEffect, useEffectEvent } from "react";

/** Run actions for ⌘/Ctrl combinations such as `k` or `shift+d`, before the editor sees them. */
export function useShortcuts(actions: Record<string, () => void>) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!event.metaKey && !event.ctrlKey) return;
    const action = actions[`${event.shiftKey ? "shift+" : ""}${event.key.toLowerCase()}`];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, []);
}
