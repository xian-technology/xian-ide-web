import type { KeyboardEvent, PointerEvent } from "react";

import { clampSize, type SizeLimits } from "../hooks/useLayout";

interface Props {
  label: string;
  axis: "x" | "y";
  /** 1 when the pane grows along the axis, -1 when it grows against it. */
  direction: 1 | -1;
  size: number;
  limits: SizeLimits;
  onResize: (size: number) => void;
}

const KEY_STEP = 16;
const KEYS: Record<Props["axis"], Record<string, number>> = {
  x: { ArrowRight: 1, ArrowLeft: -1 },
  y: { ArrowDown: 1, ArrowUp: -1 },
};

export function Resizer({ label, axis, direction, size, limits, onResize }: Props) {
  const resize = (next: number) => onResize(clampSize(next, limits));

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    const handle = event.currentTarget;
    const position = (at: globalThis.PointerEvent | PointerEvent) => (axis === "x" ? at.clientX : at.clientY);
    const start = position(event);
    const move = (next: globalThis.PointerEvent) => resize(size + direction * (position(next) - start));
    handle.setPointerCapture(event.pointerId);
    document.documentElement.dataset.resizing = axis;
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", () => {
      handle.removeEventListener("pointermove", move);
      delete document.documentElement.dataset.resizing;
    }, { once: true });
  };

  const resizeWithKeys = (event: KeyboardEvent) => {
    const step = KEYS[axis][event.key];
    if (!step) return;
    event.preventDefault();
    resize(size + direction * step * KEY_STEP);
  };

  return (
    <div
      className={`resizer resizer-${axis}`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-valuenow={size}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      onPointerDown={startDrag}
      onDoubleClick={() => onResize(limits.initial)}
      onKeyDown={resizeWithKeys}
    />
  );
}
