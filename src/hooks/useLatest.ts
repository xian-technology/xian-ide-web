import { useCallback, useRef, useState } from "react";

/**
 * The latest state per key. Every attempt reports through its own function;
 * once a newer attempt has reported, an older one is no longer shown.
 */
export function useLatest<State>() {
  const [states, setStates] = useState<Record<string, State>>({});
  const attemptsRef = useRef<Record<string, symbol>>({});

  const attempt = useCallback((key: string) => {
    const id = Symbol(key);
    let started = false;
    return (state: State) => {
      if (!started) attemptsRef.current[key] = id;
      started = true;
      if (attemptsRef.current[key] === id) setStates((current) => ({ ...current, [key]: state }));
    };
  }, []);

  return [states, attempt] as const;
}
