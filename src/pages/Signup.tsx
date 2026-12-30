import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { CodeStep } from "../components/CodeStep";
import { ErrorNotice, leaveToasts, Notice, toast } from "../components/feedback";
import { Button, Check, focusInvalid, PasswordField, RadioGroup, TextField } from "../components/form";
import { CheckWords, Words } from "../components/RecoveryWords";
import { Page } from "../components/Shell";
import { useLang, useT } from "../i18n";
import { useAfterAuth } from "../lib/after-auth";
import { ALIAS, randomAlias } from "../lib/alias";
import { api, ApiError } from "../lib/api";
import { useExitKey } from "../lib/exit";
import { deviceKind, logIn } from "../lib/auth";
import { errorText } from "../lib/errors";
import { useFormat } from "../lib/format";
import { useAction, useFocusOn, useTitle } from "../lib/hooks";
import { cleanPhone, isEgyptianMobile, isEmail } from "../lib/phone";
import { deriveRecoveryKey, newMnemonic, pubKeyHash } from "../lib/seed";
import type { TokenPair } from "../lib/types";

const MIN_PASSWORD = 10;
type Draft = { alias: string; password: string; adult: boolean };
type Refused = { alias?: string; password?: string }; // what the server said about a field, shown beside that field

/** The part both kinds of account share, with what it takes to be complete. */
function useDraft(therapist: boolean) {
  const t = useT();
  const a = t.auth;
  const lang = useLang((s) => s.lang);
  const { intent } = useAfterAuth();
  const [draft, setDraft] = useState<Draft>(() => ({ alias: intent?.alias ?? randomAlias(lang), password: "", adult: false }));
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<Refused>({});
  const [suggested, setSuggested] = useState(""); // read out, because the field changes without being typed in
  const set = (p: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...p }));
    if (p.alias !== undefined || p.password !== undefined) setRefused({});
  };
  const short = MIN_PASSWORD - draft.password.length;
  const ok = ALIAS.test(draft.alias) && short <= 0 && draft.adult;

  /** True when the error was about one of these fields, so the person should come back to them. */
  const refuse = (e: unknown): boolean => {
    if (!(e instanceof ApiError)) return false;
    if (e.status === 409) setRefused({ alias: errorText(e, t) });
    else if (e.detail === "password too common") setRefused({ password: errorText(e, t) });
    else return false;
    return true;
  };

  const fields = (
    <>
      <div className="alias-row">
        <TextField
          label={therapist ? a.username : a.alias}
          hint={therapist ? a.usernameHint : a.aliasHint}
          value={draft.alias}
          onChange={(e) => set({ alias: e.target.value.trim() })}
          error={refused.alias ?? (tried && !ALIAS.test(draft.alias) ? a.aliasBad : null)}
          dir="auto"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={32}
          required
        />
        <Button
          small
          variant="text"
          onClick={() => {
            const alias = randomAlias(lang);
            set({ alias });
            setSuggested(alias);
          }}
        >
          {a.suggest}
        </Button>
        <span className="sr-only" role="status">
          {suggested && a.suggested(suggested)}
        </span>
      </div>
      <PasswordField
        label={a.password}
        value={draft.password}
        onChange={(e) => set({ password: e.target.value })}
        hint={short > 0 && draft.password ? a.passwordLeft(short) : short > 0 && tried ? undefined : a.passwordHint}
        error={refused.password ?? (tried && short > 0 ? a.passwordShort : null)}
        maxLength={128}
        autoComplete="new-password"
        required
      />
    </>
  );
  const adult = (
    <Check
      label={a.adult}
      hint={a.adultHint}
      checked={draft.adult}
      onChange={(e) => set({ adult: e.target.checked })}
      error={tried && !draft.adult ? a.adultBad : null}
    />
  );
  return { draft, ok, tried, setTried, refuse, fields, adult };
}
type DraftState = ReturnType<typeof useDraft>;
type StepProps = { state: DraftState; step: number; setStep: (n: number) => void };

/** Alias and password, then twelve words that only this person ever has. */
function UnderAlias({ state, step, setStep }: StepProps) {
  const t = useT();
  const { draft } = state;
  const { finish } = useAfterAuth();
  const { busy, error, run } = useAction();
  const phrase = useMemo(newMnemonic, []);
  const words = phrase.split(" ");

  if (step === 1) {
    const submit = (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      state.setTried(true);
      if (state.ok) setStep(2);
      else focusInvalid(e.currentTarget);
    };
    return (
      <form className="stack form" noValidate onSubmit={submit}>
        {state.fields}
        {state.adult}
        <Button type="submit" variant="primary">
          {t.common.continue}
        </Button>
      </form>
    );
  }

  const create = (kept: boolean) =>
    void run(async () => {
      const { pub } = await deriveRecoveryKey(phrase);
      try {
        const json = { ...draft, recovery_pubkey_hash: await pubKeyHash(pub), words_saved: kept, device: deviceKind() };
        const pair = await api<TokenPair>("/auth/anonymous/signup", { method: "POST", auth: false, json });
        await finish(pair, t.auth.welcome(draft.alias), "/match");
      } catch (e) {
        if (!state.refuse(e)) throw e;
        setStep(1); // the words stay valid, only the alias or password changes
      }
    });
  if (step === 2)
    return (
      <Words
        alias={draft.alias}
        words={words}
        skip={{ busy, error, onSkip: () => create(false) }}
        onNext={() => setStep(3)}
        onBack={() => setStep(1)}
      />
    );
  return <CheckWords words={words} busy={busy} error={error} onDone={() => create(true)} onBack={() => setStep(2)} />;
}

/** Alias and password, a legal name and a phone or email that is checked with a code. */
function WithName({ state, step, setStep }: StepProps) {
  const t = useT();
  const a = t.auth;
  const { draft, tried } = state;
  const { intent, finish } = useAfterAuth();
  const { busy, error, setError, run } = useAction();
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [registration, setRegistration] = useState("");
  const contactOk = isEmail(contact) || isEgyptianMobile(contact);
  const nameOk = name.trim().length >= 3;

  // Nobody has said yet what this account is for, and the two uses have nothing in common.
  if (step === 3)
    return (
      <div className="stack form">
        <p>{a.whichBody}</p>
        <div className="row">
          <Link className="btn btn-secondary" to="/match">
            {t.home.match}
          </Link>
          <Link className="btn btn-secondary" to="/practice">
            {t.practice.applyTitle}
          </Link>
        </div>
      </div>
    );

  if (step === 2) {
    const confirm = (otp: string) =>
      void run(async () => {
        const json = { registration_id: registration, otp, device: deviceKind() };
        const pair = await api<TokenPair>("/auth/verified/confirm", { method: "POST", auth: false, json });
        if (intent?.from || intent?.slotId) return finish(pair, a.welcome(draft.alias));
        logIn(pair);
        toast(a.welcome(draft.alias));
        setStep(3);
      });
    const restart = () => {
      setError(null);
      setStep(1);
    };
    return (
      <CodeStep
        body={a.codeBody(`\u2068${contact.trim()}\u2069`)}
        busy={busy}
        error={error}
        submitLabel={a.verify}
        onRestart={restart}
        onSubmit={confirm}
      />
    );
  }

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    state.setTried(true);
    if (!state.ok || !contactOk || !nameOk) return focusInvalid(form);
    void run(async () => {
      try {
        const reach = isEmail(contact) ? { email: contact.trim() } : { phone: cleanPhone(contact) };
        const json = { ...draft, legal_name: name.trim(), ...reach };
        const r = await api<{ registration_id: string }>("/auth/verified/start", { method: "POST", auth: false, json });
        setRegistration(r.registration_id);
        setStep(2);
      } catch (err) {
        if (!state.refuse(err)) throw err;
        focusInvalid(form);
      }
    });
  };
  return (
    <form className="stack form" noValidate onSubmit={submit}>
      {state.fields}
      <TextField
        label={a.legalName}
        hint={a.legalNameHint}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={tried && !nameOk ? a.legalNameBad : null}
        autoComplete="name"
        maxLength={120}
        required
      />
      <TextField
        label={a.contact}
        hint={a.contactHint}
        value={contact}
        onChange={(e) => setContact(e.target.value)}
        error={tried && !contactOk ? a.contactBad : null}
        dir="ltr"
        autoCapitalize="none"
        spellCheck={false}
        required
      />
      {state.adult}
      <ErrorNotice error={error} />
      <Button type="submit" variant="primary" busy={busy} busyLabel={a.sending}>
        {a.sendCode}
      </Button>
    </form>
  );
}

export default function Signup() {
  const t = useT();
  const exitKey = useExitKey((s) => s.on);
  const a = t.auth;
  useTitle(a.signupTitle);
  const { intent } = useAfterAuth();
  const [params] = useSearchParams();
  const [kind, setKind] = useState<"alias" | "name">(params.has("type") ? "name" : "alias");
  const [step, moveTo] = useState(1);
  const setStep = (n: number) => {
    leaveToasts(); // "copied" has nothing to do with the next step
    moveTo(n);
  };
  const f = useFormat();
  const state = useDraft(intent?.from === "/practice");
  const heading = useFocusOn(step);
  const titles = kind === "alias" ? [a.signupTitle, a.wordsTitle, a.checkTitle] : [a.signupTitle, a.code, a.whichTitle];
  const counted = kind === "alias" ? 3 : 2;
  const Steps: (p: StepProps) => ReactNode = kind === "alias" ? UnderAlias : WithName;
  return (
    <Page narrow>
      <div className="page-head">
        {step <= counted && (
          <p className="soft" id="signup-step">
            {a.stepOf(step, counted)}
          </p>
        )}
        <h1 ref={heading} tabIndex={-1} className="no-ring" aria-describedby={step <= counted ? "signup-step" : undefined}>
          {titles[step - 1]}
        </h1>
      </div>
      <div className="stack" style={{ "--gap": "2rem" }}>
        {step === 1 && (
          <>
            {intent?.slotId && <Notice>{intent.at && intent.who ? a.holding(intent.who, f.whenIn(intent.at)) : a.continueBooking}</Notice>}
            <RadioGroup
              legend={a.kinds}
              layout="half"
              value={kind}
              onChange={setKind}
              options={[
                { value: "alias", label: a.anon, note: a.anonHint },
                { value: "name", label: a.verified, note: a.verifiedHint },
              ]}
            />
          </>
        )}
        {step > 1 && step <= counted && intent?.slotId && <p className="soft">{a.notHeldYet}</p>}
        <Steps state={state} step={step} setStep={setStep} />
        {step === 1 && (
          <p>
            {a.haveAccount}{" "}
            <Link to="/login" state={intent}>
              {a.login}
            </Link>
          </p>
        )}
        {step === 1 && (
          <p className="small soft">
            {a.exitNote} {exitKey && <span className="keys-only">{t.strip.exitKeys}</span>}
          </p>
        )}
      </div>
    </Page>
  );
}
