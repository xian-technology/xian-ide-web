/** The result of an action, so the view that started it can show what happened. */
export type Outcome<Value = undefined> =
  | { ok: true; value: Value }
  | { ok: false; message: string };

export function done<Value>(value: Value): Outcome<Value> {
  return { ok: true, value };
}

export function failed(error: unknown): { ok: false; message: string } {
  return { ok: false, message: error instanceof Error ? error.message : String(error) };
}
