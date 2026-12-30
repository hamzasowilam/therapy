import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { CodeStep } from "../components/CodeStep";
import { ErrorNotice, toast } from "../components/feedback";
import { Button, focusInvalid, PasswordField, RadioGroup, TextArea, TextField } from "../components/form";
import { Page } from "../components/Shell";
import { useT } from "../i18n";
import { useAfterAuth } from "../lib/after-auth";
import { ALIAS } from "../lib/alias";
import { api, ApiError } from "../lib/api";
import { deviceKind } from "../lib/auth";
import { useAction, useTitle } from "../lib/hooks";
import { cleanPhone, isEgyptianMobile, isEmail } from "../lib/phone";
import { deriveRecoveryKey, isValidMnemonic, signRecovery, toHex, unknownWords, wordCount } from "../lib/seed";
import type { TokenPair } from "../lib/types";

/** With a second factor on, a new password alone does not log anyone in. */
function useFinishReset() {
  const a = useT().auth;
  const nav = useNavigate();
  const { finish, intent } = useAfterAuth();
  return async (ask: () => Promise<TokenPair>) => {
    let pair: TokenPair;
    try {
      pair = await ask();
    } catch (e) {
      if (!(e instanceof ApiError && e.detail === "code required")) throw e;
      nav("/login", { replace: true, state: intent });
      return toast(a.recoveredLogin);
    }
    await finish(pair, a.recovered);
  };
}

function ByWords() {
  const t = useT();
  const a = t.auth;
  const finish = useFinishReset();
  const { busy, error, run } = useAction();
  const [tried, setTried] = useState(false);
  const [f, setF] = useState({ alias: "", phrase: "", password: "" });
  const aliasOk = ALIAS.test(f.alias);
  const phraseOk = isValidMnemonic(f.phrase);
  const passwordOk = f.password.length >= 10;
  const misspelt = unknownWords(f.phrase);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    if (!phraseOk || !aliasOk || !passwordOk) return focusInvalid(e.currentTarget);
    void run(() =>
      finish(async () => {
        const { nonce } = await api<{ nonce: string }>("/auth/recover/challenge", {
          method: "POST",
          auth: false,
          json: { alias: f.alias },
        });
        const { priv, pub } = await deriveRecoveryKey(f.phrase);
        const json = {
          alias: f.alias,
          nonce,
          public_key: toHex(pub),
          signature: signRecovery(priv, f.alias, nonce),
          new_password: f.password,
          device: deviceKind(),
        };
        return api<TokenPair>("/auth/recover", { method: "POST", auth: false, json });
      }),
    );
  };
  return (
    <form className="stack form" noValidate onSubmit={submit}>
      <TextField
        label={a.alias}
        value={f.alias}
        onChange={(e) => setF({ ...f, alias: e.target.value.trim() })}
        error={tried && !aliasOk ? a.aliasBad : null}
        dir="auto"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
      />
      <TextArea
        label={a.phrase}
        hint={
          <>
            {a.phraseHint} {a.phraseCount(wordCount(f.phrase))}
          </>
        }
        value={f.phrase}
        onChange={(e) => setF({ ...f, phrase: e.target.value })}
        error={tried && !phraseOk ? (misspelt.length ? a.phraseUnknown(misspelt.join(", ")) : a.phraseBad) : null}
        rows={3}
        dir="ltr"
        lang="en"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        required
      />
      <PasswordField
        label={a.newPassword}
        hint={a.passwordHint}
        error={tried && !passwordOk ? a.passwordShort : null}
        value={f.password}
        onChange={(e) => setF({ ...f, password: e.target.value })}
        autoComplete="new-password"
        maxLength={128}
        required
      />
      <ErrorNotice error={error} />
      <Button type="submit" variant="primary" busy={busy} busyLabel={a.recovering}>
        {a.recover}
      </Button>
      <p className="small soft">{a.recoverNote}</p>
    </form>
  );
}

function ByCode() {
  const t = useT();
  const a = t.auth;
  const finish = useFinishReset();
  const { busy, error, setError, run } = useAction();
  const [tried, setTried] = useState(false);
  const [contact, setContact] = useState("");
  const [password, setPassword] = useState("");
  const [reset, setReset] = useState<string | null>(null);
  const ok = isEmail(contact) || isEgyptianMobile(contact);

  if (reset) {
    const confirm = (otp: string) => {
      if (password.length < 10) return setError(a.passwordShort);
      const json = { reset_id: reset, otp, new_password: password, device: deviceKind() };
      void run(() => finish(() => api<TokenPair>("/auth/verified/reset/confirm", { method: "POST", auth: false, json })));
    };
    const restart = () => {
      setReset(null);
      setError(null);
    };
    return (
      <CodeStep
        body={a.codeBodyReset(`\u2068${contact.trim()}\u2069`)}
        busy={busy}
        error={error}
        submitLabel={a.recover}
        onRestart={restart}
        onSubmit={confirm}
      >
        <PasswordField
          label={a.newPassword}
          hint={a.passwordHint}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          maxLength={128}
          required
        />
      </CodeStep>
    );
  }
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    if (!ok) return focusInvalid(e.currentTarget);
    void run(async () => {
      const json = isEmail(contact) ? { email: contact.trim() } : { phone: cleanPhone(contact) };
      const r = await api<{ reset_id: string }>("/auth/verified/reset/start", { method: "POST", auth: false, json });
      setReset(r.reset_id);
    });
  };
  return (
    <form className="stack form" noValidate onSubmit={submit}>
      <TextField
        label={a.contact}
        hint={a.contactHint}
        error={tried && !ok ? a.contactBad : null}
        value={contact}
        onChange={(e) => setContact(e.target.value)}
        dir="ltr"
        autoCapitalize="none"
        spellCheck={false}
        required
      />
      <ErrorNotice error={error} />
      <Button type="submit" variant="primary" busy={busy} busyLabel={a.sending}>
        {a.sendCode}
      </Button>
    </form>
  );
}

export default function Recover() {
  const a = useT().auth;
  useTitle(a.recoverTitle);
  const [how, setHow] = useState<"words" | "code">("words");
  return (
    <Page narrow>
      <div className="page-head">
        <h1>{a.recoverTitle}</h1>
      </div>
      <div className="stack" style={{ "--gap": "2rem" }}>
        <RadioGroup
          legend={a.recoverKinds}
          layout="half"
          value={how}
          onChange={setHow}
          options={[
            { value: "words", label: a.byWords, note: a.byWordsHint },
            { value: "code", label: a.byCode, note: a.byCodeHint },
          ]}
        />
        {how === "words" ? <ByWords /> : <ByCode />}
      </div>
    </Page>
  );
}
