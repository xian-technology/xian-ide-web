import { useEffect, useRef, type ReactNode } from "react";

interface Props { label: string; className?: string; onClose: () => void; children: ReactNode }

/** A modal that closes with Escape or a click beside it and returns focus to where it was. */
export function Dialog({ label, className = "", onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-label={label}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
    >
      <div className="dialog-content">{children}</div>
    </dialog>
  );
}
