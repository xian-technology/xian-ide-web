import { useCallback, useRef, useState } from "react";

export interface ActivityEntry {
  id: number;
  type: "info" | "success" | "error" | "result";
  message: string;
  timestamp: number;
}

export type Log = (type: ActivityEntry["type"], message: string) => void;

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
