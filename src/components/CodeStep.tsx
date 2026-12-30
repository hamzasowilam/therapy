import { useState, type FormEvent, type ReactNode } from "react";
import { useT } from "../i18n";
import { DEMO } from "../lib/api";
import { toLatinDigits } from "../lib/phone";
import { ErrorNotice } from "./feedback";
import { Button, TextField } from "./form";

type CodeFieldProps = { label: string; hint?: string; value: string; onChange: (code: string) => void };

/** Six digits, whichever way they are typed: Arabic digits and spaces are fine. */
export const CodeField = ({ label, hint, value, onChange }: CodeFieldProps) => (
  <TextField
    label={label}
    hint={hint}
    className="code-input ltr"
    inputMode="numeric"
    autoComplete="one-time-code"
    value={value}
    onChange={(e) => onChange(toLatinDigits(e.target.value).replace(/\D/g, "").slice(0, 6))}
    required
  />
);

/** The second step of a login: the app's code, or one of the backup codes saved when it was turned on. */
export function SecondCode({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const a = useT().auth;
  const [backup, setBackup] = useState(false);
  return (
    <div className="stack">
      {backup ? (
        <TextField
          key="backup"
          label={a.backupCode}
          hint={a.backupHint}
          className="ltr"
          dir="ltr"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          value={value}
          onChange={(e) => onChange(e.target.value.trim().toLowerCase())}
          autoFocus
          required
        />
      ) : (
        <CodeField label={a.appCode} hint={DEMO ? a.codeDemo : undefined} value={value} onChange={onChange} />
      )}
      <div>
        <Button
          small
          variant="text"
          onClick={() => {
            setBackup(!backup);
            onChange("");
          }}
        >
          {backup ? a.useApp : a.useBackup}
        </Button>
      </div>
    </div>
  );
}

type Props = {
  body: string;
  busy: boolean;
  error: string | null;
  submitLabel: string;
  onSubmit: (code: string) => void;
  onRestart: () => void;
  children?: ReactNode;
};

/** The "type the 6 digits we sent you" step, shared by sign-up and password reset. */
export function CodeStep({ body, busy, error, submitLabel, onSubmit, onRestart, children }: Props) {
  const a = useT().auth;
  const [code, setCode] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(code);
  };
  return (
    <form className="stack form" onSubmit={submit}>
      <p>{body}</p>
      <CodeField label={a.code} hint={DEMO ? a.codeDemo : import.meta.env.DEV ? a.codeDev : undefined} value={code} onChange={setCode} />
      {children}
      <ErrorNotice error={error} />
      <div className="row">
        <Button type="submit" variant="primary" busy={busy} busyLabel={a.verifying} disabled={code.length !== 6}>
          {submitLabel}
        </Button>
        <Button onClick={onRestart}>{a.startAgain}</Button>
      </div>
    </form>
  );
}
