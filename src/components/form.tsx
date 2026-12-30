import {
  forwardRef,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { useT } from "../i18n";
import { Icon } from "./Icon";

/** `danger` ends something for good. `warn` is the button that leads there. */
type Variant = "primary" | "secondary" | "danger" | "warn" | "text";
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  busy?: boolean;
  busyLabel?: string;
  small?: boolean;
  block?: boolean;
};
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", busy = false, busyLabel, small, block, className = "", children, disabled, onClick, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      {...rest}
      className={`btn btn-${variant} ${small ? "btn-small" : ""} ${block ? "btn-block" : ""} ${className}`}
      disabled={disabled}
      aria-busy={busy || undefined}
      onClick={(e) => {
        if (busy) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
    >
      {busy ? (busyLabel ?? children) : children}
    </button>
  );
});

type Common = { label: ReactNode; hint?: ReactNode; error?: string | null; optional?: boolean };
function useFieldIds(hint: unknown, error: unknown) {
  const id = useId();
  return { id, hintId: hint ? `${id}-h` : undefined, errorId: error ? `${id}-e` : undefined };
}
function Shell({
  id,
  hintId,
  errorId,
  label,
  hint,
  error,
  optional,
  children,
}: Common & { id: string; hintId?: string; errorId?: string; children: ReactNode }) {
  const t = useT();
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="optional"> ({t.common.optional})</span>}
      </label>
      {children}
      {error && (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      )}
      {hint && (
        <p className="hint" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  );
}
/** After a form is refused, go to the first field that needs attention. Its message is read out with it. When the focus
 *  is there already nothing moves, so the message is said through a line of its own, inside the form because everything
 *  outside an open dialog is silent. */
export const focusInvalid = (form: HTMLElement): void =>
  void setTimeout(() => {
    const field = form.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] input');
    if (!field) return;
    if (document.activeElement !== field) return field.focus();
    const message = document.getElementById(field.getAttribute("aria-describedby")?.split(" ")[0] ?? "")?.textContent ?? "";
    let line = form.querySelector<HTMLElement>("[data-said]");
    if (!line) {
      line = document.createElement("p");
      line.className = "sr-only";
      line.dataset.said = "";
      line.setAttribute("role", "alert");
      form.append(line);
    }
    const said = line;
    said.textContent = ""; // emptied first, or the same words a second time would not be read
    setTimeout(() => (said.textContent = message), 80);
  });

const described = (a?: string, b?: string) => [a, b].filter(Boolean).join(" ") || undefined;

export function TextField({ label, hint, error, optional, className = "", ...rest }: Common & InputHTMLAttributes<HTMLInputElement>) {
  const ids = useFieldIds(hint, error);
  return (
    <Shell {...ids} {...{ label, hint, error, optional }}>
      <input
        {...rest}
        id={ids.id}
        className={`input ${className}`}
        aria-invalid={!!error || undefined}
        aria-describedby={described(ids.errorId, ids.hintId)}
      />
    </Shell>
  );
}

export function PasswordField({ label, hint, error, ...rest }: Common & InputHTMLAttributes<HTMLInputElement>) {
  const t = useT();
  const ids = useFieldIds(hint, error);
  const [show, setShow] = useState(false);
  return (
    <Shell {...ids} {...{ label, hint, error }}>
      <div className="input-wrap">
        <input
          {...rest}
          id={ids.id}
          type={show ? "text" : "password"}
          className="input"
          dir="auto"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={!!error || undefined}
          aria-describedby={described(ids.errorId, ids.hintId)}
        />
        <button
          type="button"
          className="btn btn-icon"
          aria-label={show ? t.common.hidePassword : t.common.showPassword}
          onClick={() => setShow(!show)}
        >
          <Icon name={show ? "eyeOff" : "eye"} />
        </button>
      </div>
    </Shell>
  );
}

export function TextArea({ label, hint, error, optional, ...rest }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ids = useFieldIds(hint, error);
  return (
    <Shell {...ids} {...{ label, hint, error, optional }}>
      <textarea
        {...rest}
        id={ids.id}
        className="input"
        aria-invalid={!!error || undefined}
        aria-describedby={described(ids.errorId, ids.hintId)}
      />
    </Shell>
  );
}

export function Select({ label, hint, error, children, ...rest }: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  const ids = useFieldIds(hint, error);
  return (
    <Shell {...ids} {...{ label, hint, error }}>
      <select {...rest} id={ids.id} className="input" aria-describedby={described(ids.errorId, ids.hintId)}>
        {children}
      </select>
    </Shell>
  );
}

/** One box to tick, with its message read out together with it. */
export function Check({ label, hint, error, ...rest }: Common & InputHTMLAttributes<HTMLInputElement>) {
  const ids = useFieldIds(hint, error);
  return (
    <div className="field">
      <label className="check">
        <input
          {...rest}
          type="checkbox"
          id={ids.id}
          aria-invalid={!!error || undefined}
          aria-describedby={described(ids.errorId, ids.hintId)}
        />
        <span>{label}</span>
      </label>
      {error && (
        <p className="field-error" id={ids.errorId}>
          {error}
        </p>
      )}
      {hint && (
        <p className="hint" id={ids.hintId}>
          {hint}
        </p>
      )}
    </div>
  );
}

export type Option<V extends string> = { value: V; label: ReactNode; note?: ReactNode; disabled?: boolean; group?: string };
type GroupProps<V extends string> = {
  legend: ReactNode;
  hint?: ReactNode;
  /** The hint changes while someone is choosing, so it is read out when it does. */
  liveHint?: boolean;
  error?: string | null;
  options: Option<V>[];
  layout?: "wrap" | "stack" | "half";
};
const LAYOUT = { wrap: "choices", stack: "choices-stack", half: "choices-half" };

function Group<V extends string>({
  legend,
  hint,
  liveHint,
  error,
  options,
  layout = "wrap",
  type,
  isOn,
  onPick,
}: GroupProps<V> & { type: "radio" | "checkbox"; isOn: (v: V) => boolean; onPick: (v: V) => void }) {
  const name = useId();
  const choice = (o: Option<V>) => (
    <label className="choice" key={o.value}>
      {/* one that can't be chosen now can still be reached, so the hint can say why */}
      <input
        type={type}
        name={name}
        value={o.value}
        checked={isOn(o.value)}
        aria-disabled={o.disabled || undefined}
        // the first one gets the focus when nothing was chosen, so the message is read out with it
        aria-describedby={error && o === options[0] ? `${name}-e` : undefined}
        aria-invalid={(type === "checkbox" && !!error) || undefined}
        onChange={() => o.disabled || onPick(o.value)}
      />
      <span>
        {o.label}
        {o.note && <small>{o.note}</small>}
      </span>
    </label>
  );
  // options with the same group stand together behind its name
  const parts = [...new Set(options.map((o) => o.group))];
  return (
    <fieldset className="group" data-invalid={!!error || undefined} aria-describedby={hint ? `${name}-h` : undefined}>
      <legend>{legend}</legend>
      {/* above the choices: under a long list it would be off the screen */}
      {error && (
        <p className="field-error" id={`${name}-e`}>
          {error}
        </p>
      )}
      {hint && (
        <p className="hint" id={`${name}-h`} role={liveHint ? "status" : undefined}>
          {hint}
        </p>
      )}
      <div className={LAYOUT[layout]}>
        {parts.map((part, i) =>
          part ? (
            <div className="choice-part" role="group" aria-labelledby={`${name}-${i}`} key={part}>
              <p id={`${name}-${i}`}>{part}</p>
              <div className="choices">{options.filter((o) => o.group === part).map(choice)}</div>
            </div>
          ) : (
            options.map(choice)
          ),
        )}
      </div>
    </fieldset>
  );
}
export const RadioGroup = <V extends string>({ value, onChange, ...p }: GroupProps<V> & { value: V; onChange: (v: V) => void }) => (
  <Group {...p} type="radio" isOn={(v) => v === value} onPick={onChange} />
);
export const CheckGroup = <V extends string>({ value, onChange, ...p }: GroupProps<V> & { value: V[]; onChange: (v: V[]) => void }) => (
  <Group
    {...p}
    type="checkbox"
    isOn={(v) => value.includes(v)}
    onPick={(v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])}
  />
);
