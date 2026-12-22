import { useCallback, useRef, useState } from "react";

export type Exclusively = (run: () => Promise<void>) => Promise<void>;

/** Runs one signing action at a time, because the wallet shows one approval at a time. */
export function useExclusive() {
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);

  const exclusively = useCallback<Exclusively>(async (run) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await run();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  return { busy, exclusively };
}
