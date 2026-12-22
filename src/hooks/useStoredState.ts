import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

import { readStored, writeStored } from "../lib/storage";

/** State kept in browser storage. `parse` turns whatever was stored into a valid value. */
export function useStoredState<Value>(
  key: string,
  parse: (stored: unknown) => Value,
): [Value, Dispatch<SetStateAction<Value>>] {
  const [value, setValue] = useState(() => parse(readStored(key)));
  useEffect(() => writeStored(key, value), [key, value]);
  return [value, setValue];
}
