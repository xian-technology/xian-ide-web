import { useCallback, useRef, useState } from "react";

export interface Toast {
  id: number;
  message: string;
  tone: "info" | "error";
  action?: { label: string; run: () => void };
}

const VISIBLE_MS = 7000;

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback((toast: Omit<Toast, "id">) => {
    const id = nextId.current++;
    setToasts((current) => [...current, { ...toast, id }]);
    setTimeout(() => dismiss(id), VISIBLE_MS);
  }, [dismiss]);

  const dismissErrors = useCallback(() => {
    setToasts((current) => current.filter(({ tone }) => tone !== "error"));
  }, []);

  return { toasts, showToast, dismiss, dismissErrors };
}
