import { useCallback, useRef, useState } from "react";

import { displayValue } from "../lib/contract-args";
import type { SendCallResult } from "../lib/wallet";

export interface ActivityEntry {
  id: number;
  type: "info" | "success" | "error" | "result";
  message: string;
  timestamp: number;
}

export type Log = (type: ActivityEntry["type"], message: string) => void;

/** Record a sent transaction: that it is `done`, or that the network has yet to confirm it. */
export function logSent(log: Log, result: SendCallResult, label: string, done: string): void {
  if (result.status === "pending") log("info", `${label} is awaiting confirmation`);
  else log("success", `${label} ${done}`);
  log("result", displayValue(result, 2));
}

/** What happened in this session, oldest first. */
export function useActivity() {
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const nextId = useRef(0);
  const log = useCallback<Log>((type, message) => {
    const entry = { id: nextId.current++, type, message, timestamp: Date.now() };
    setActivity((current) => [...current, entry]);
  }, []);
  const clearActivity = useCallback(() => setActivity([]), []);
  return { activity, log, clearActivity };
}
