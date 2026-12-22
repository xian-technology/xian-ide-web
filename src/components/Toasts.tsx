import { X } from "lucide-react";

import type { Toast } from "../hooks/useToasts";

export function Toasts({ toasts, onDismiss }: { toasts: readonly Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map(({ id, message, tone, action }) => (
        <div key={id} className="toast" data-tone={tone}>
          <span>{message}</span>
          {action && (
            <button type="button" className="toast-action" onClick={() => { action.run(); onDismiss(id); }}>{action.label}</button>
          )}
          <button type="button" className="icon-button" aria-label="Dismiss" onClick={() => onDismiss(id)}>
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
