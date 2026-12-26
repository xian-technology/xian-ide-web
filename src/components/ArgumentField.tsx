interface Props {
  id: string;
  name: string;
  type: string;
  value: string;
  hint?: string;
  error?: string;
  onChange: (value: string) => void;
}

const PLACEHOLDERS: Record<string, string> = { list: "[ ]", dict: "{ }" };

/** One typed contract argument, for a constructor or a function call. */
export function ArgumentField({ id, name, type, value, hint, error, onChange }: Props) {
  const control = {
    id,
    className: "input mono",
    value,
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? `${id}-error` : undefined,
  };
  return (
    <div className="field">
      <label htmlFor={id}>
        <span className="mono">{name}</span> <span className="type">{type}</span>
      </label>
      {type === "bool" ? (
        <select {...control} onChange={(event) => onChange(event.target.value)}>
          <option value="">{hint ?? "Choose…"}</option>
          <option value="true">True</option>
          <option value="false">False</option>
        </select>
      ) : (
        <input
          {...control}
          placeholder={hint ?? PLACEHOLDERS[type.toLowerCase().split("[", 1)[0] ?? ""]}
          autoComplete="off"
          spellCheck={false}
          data-decimal={type.toLowerCase() === "decimal" || undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {error && <span className="field-error" id={`${id}-error`} role="alert">{error}</span>}
    </div>
  );
}
