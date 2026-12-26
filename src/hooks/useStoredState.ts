import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { readStored, writeStored } from "../lib/storage";

/**
 * State kept in browser storage. `parse` turns whatever was stored into a valid
 * value. With `followTabs` a change made in another tab arrives here as well.
 */
export function useStoredState<Value>(
  key: string,
  parse: (stored: unknown) => Value,
  { followTabs = false } = {},
): [Value, Dispatch<SetStateAction<Value>>] {
  const [value, setValue] = useState(() => parse(readStored(key)));
  // Writing another tab's value back could undo what it wrote in the meantime.
  const theirs = useRef<Value | undefined>(undefined);
  useEffect(() => {
    if (value !== theirs.current) writeStored(key, value);
  }, [key, value]);
  useEffect(() => {
    if (!followTabs) return;
    const follow = (event: StorageEvent) => {
      if (event.key !== key) return;
      theirs.current = parse(readStored(key));
      setValue(theirs.current);
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, [followTabs, key, parse]);
  return [value, setValue];
}
