import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { CodeField, SecondCode } from "../components/CodeStep";
import { Contact } from "../components/Contact";
import { clearToasts, Dialog, ErrorNotice, LoadError, Loading, Notice, Status, toast } from "../components/feedback";
import { Button, PasswordField } from "../components/form";
import { CheckWords, Words } from "../components/RecoveryWords";
import { Page } from "../components/Shell";
import { useT } from "../i18n";
import { api, DEMO, tokens } from "../lib/api";
import { logIn } from "../lib/auth";
import { useFormat } from "../lib/format";
import { useAction, useLoad, useTitle } from "../lib/hooks";
import { deriveRecoveryKey, newMnemonic, pubKeyHash } from "../lib/seed";
import type { Account as AccountInfo, Device, SavedNote, TokenPair } from "../lib/types";

const NEW_WORDS = "new-words";

const Section = ({ id, title, body, children }: { id?: string; title: string; body?: string; children: ReactNode }) => (
  <section>
    <div>
      <h2 id={id} tabIndex={id ? -1 : undefined} className="no-ring">
        {title}
      </h2>
      {body && <p className="soft">{body}</p>}
    </div>
    <div>{children}</div>
  </section>
);

function ChangePassword({ info }: { info: AccountInfo }) {
  const t = useT();
  const a = t.account;
  const { busy, error, setError, run } = useAction();
  const [v, setV] = useState({ current: "", new: "" });
  const [code, setCode] = useState("");
  const [done, setDone] = useState(false);
  const needsCode = info.second_factor;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (v.new.length < 10) return setError(t.auth.passwordShort);
    void run(async () => {
      logIn(await api<TokenPair>("/account/password", { method: "POST", json: needsCode ? { ...v, code } : v }));
      setV({ current: "", new: "" });
      setCode("");
      toast(a.changed);
      setDone(true);
    });
  };
  return (
    <Section title={a.password} body={a.passwordBody}>
      <form className="stack form" onSubmit={submit}>
        <PasswordField
          label={a.current}
          value={v.current}
          onChange={(e) => setV({ ...v, current: e.target.value })}
          autoComplete="current-password"
          required
        />
        <PasswordField
          label={t.auth.newPassword}
          hint={t.auth.passwordHint}
          value={v.new}
          onChange={(e) => setV({ ...v, new: e.target.value })}
          autoComplete="new-password"
          maxLength={128}
          required
        />
        {needsCode && <SecondCode value={code} onChange={setCode} />}
        <ErrorNotice error={error} />
        <Button type="submit" busy={busy}>
          {a.change}
        </Button>
      </form>
      {/* whoever knew the password could have made words of their own with it */}
      <div role="status">
        {done && info.track === "ANONYMOUS" && (
          <Notice>
            <p>{a.wordsAfterPassword}</p>
            <div>
              <Button small onClick={() => document.getElementById(NEW_WORDS)?.focus()}>
                {a.wordsGoTo}
              </Button>
            </div>
          </Notice>
        )}
      </div>
    </Section>
  );
}

function Devices() {
  const t = useT();
  const a = t.account;
  const f = useFormat();
  const { data, error, reload } = useLoad(() => api<Device[]>("/account/devices"), []);
  const end = useAction();
  const close = (d: Device) =>
    void end.run(async () => {
      await api(`/account/devices/${d.id}`, { method: "DELETE" });
      toast(a.ended);
      await reload();
    });
  const others = (data ?? []).filter((d) => !d.current);
  const closeOthers = () =>
    void end.run(async () => {
      await Promise.all(others.map((d) => api(`/account/devices/${d.id}`, { method: "DELETE" })));
      toast(a.endedOthers);
      await reload();
    });
  const at = (seconds: number) => f.whenIn(new Date(seconds * 1000).toISOString());
  return (
    <Section title={a.devices} body={a.devicesBody}>
      {error ? (
        <LoadError error={error} retry={reload} />
      ) : !data ? (
        <Loading blocks={1} height="3.5rem" />
      ) : (
        <ul className="lines">
          {data.map((d) => {
            const name = d.kind ? t.common[d.kind] : a.device;
            const seen = at(d.seen);
            return (
              <li key={d.id}>
                <span>
                  {name}
                  <br />
                  <span className="small soft">
                    {a.since(at(d.since))}
                    <br />
                    {a.seen(seen)}
                  </span>
                </span>
                {d.current ? (
                  <Status tone="ok">{a.thisDevice}</Status>
                ) : (
                  <Button variant="text" small aria-label={`${a.end}: ${name}, ${seen}`} onClick={() => close(d)}>
                    {a.end}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {others.length > 0 && (
        <Button small busy={end.busy} onClick={closeOthers}>
          {a.endOthers}
        </Button>
      )}
      <ErrorNotice error={end.error} />
    </Section>
  );
}

type Proof = { password: string; code?: string };

/** Asks who is there before something that weakens or replaces a login. */
function ProofDialog(p: {
  title: string;
  body: string;
  yes: string;
  danger?: boolean;
  needsCode: boolean;
  onProof: (x: Proof) => Promise<void>;
  onClose: () => void;
}) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  return (
    <Dialog
      title={p.title}
      onClose={p.onClose}
      onSubmit={() => void run(() => p.onProof(p.needsCode ? { password, code } : { password }))}
      actions={
        <>
          <Button type="submit" variant={p.danger ? "danger" : "primary"} busy={busy} disabled={!password || (p.needsCode && !code)}>
            {p.yes}
          </Button>
          <Button onClick={p.onClose}>{t.common.cancel}</Button>
        </>
      }
    >
      <p>{p.body}</p>
      <PasswordField
        label={t.common.confirmPassword}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="current-password"
        required
      />
      {p.needsCode && <SecondCode value={code} onChange={setCode} />}
      <ErrorNotice error={error} />
    </Dialog>
  );
}

function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useT();
  const a = t.account;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      toast(t.common.copied);
    } catch {
      toast(t.errors.copy, { bad: true });
    }
  };
  return (
    <Dialog
      title={a.codesTitle}
      onClose={onDone}
      actions={
        <>
          <Button variant="primary" onClick={onDone}>
            {a.codesDone}
          </Button>
          <Button onClick={() => void copy()}>{a.codesCopy}</Button>
        </>
      }
    >
      <p>{a.codesBody}</p>
      <ul className="codes ltr">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </Dialog>
  );
}

function SecondFactor({ info, onChange }: { info: AccountInfo; onChange: () => Promise<void> }) {
  const t = useT();
  const a = t.account;
  const { busy, error, run } = useAction();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null); // shown once, right after they are made
  const [asking, setAsking] = useState<"codes" | "off" | null>(null);
  const fromEarnings = (useLocation().state as { from?: string } | null)?.from === "earnings"; // asked for before a payout
  const copyKey = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      toast(t.common.copied);
    } catch {
      toast(t.errors.copy, { bad: true });
    }
  };
  const start = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setSetup(await api("/account/second-factor/start", { method: "POST", json: { password } }));
      setPassword("");
    });
  };
  const confirm = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const pair = await api<TokenPair & { backup_codes: string[] }>("/account/second-factor/confirm", { method: "POST", json: { code } });
      logIn(pair);
      setCodes(pair.backup_codes);
      setSetup(null);
      setCode("");
      await onChange();
      toast(a.factorDone);
    });
  };
  const makeCodes = async (json: Proof) => {
    const r = await api<{ backup_codes: string[] }>("/account/second-factor/backup-codes", { method: "POST", json });
    setAsking(null);
    setCodes(r.backup_codes);
  };
  const turnOff = async (json: Proof) => {
    logIn(await api<TokenPair>("/account/second-factor/off", { method: "POST", json }));
    setAsking(null);
    toast(a.factorStopped);
    await onChange();
  };
  return (
    <Section id="two-step" title={a.factor} body={a.factorBody}>
      {info.second_factor ? (
        <>
          <Status tone="ok">{a.factorOn}</Status>
          {fromEarnings && (
            <div>
              <Link className="btn btn-primary" to="/practice?tab=earnings">
                {a.backToEarnings}
              </Link>
            </div>
          )}
          <p className="small soft">{a.factorLost}</p>
          <Contact />
          <div className="row">
            <Button small onClick={() => setAsking("codes")}>
              {a.codesNew}
            </Button>
            {!info.second_factor_required && (
              <Button small variant="text" onClick={() => setAsking("off")}>
                {a.factorStop}
              </Button>
            )}
          </div>
        </>
      ) : setup ? (
        <form className="stack form" onSubmit={confirm}>
          <p>{a.factorKey}</p>
          <p className="small">{a.factorApps}</p>
          <p className="secret ltr">
            <strong>{setup.secret.match(/.{1,4}/g)!.join(" ")}</strong>
          </p>
          <div>
            <Button small onClick={() => void copyKey(setup.secret)}>
              {a.factorCopy}
            </Button>
          </div>
          <p>
            <a href={setup.uri}>{a.factorLink}</a>
          </p>
          <CodeField label={t.auth.code} hint={DEMO ? t.auth.codeDemo : undefined} value={code} onChange={setCode} />
          <ErrorNotice error={error} />
          <Button type="submit" variant="primary" busy={busy} disabled={code.length !== 6}>
            {a.factorStart}
          </Button>
        </form>
      ) : (
        <form className="stack form" onSubmit={start}>
          {info.second_factor_required && <Notice tone="warn">{a.factorNeeded}</Notice>}
          <PasswordField
            label={t.common.confirmPassword}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
          <ErrorNotice error={error} />
          <Button type="submit" busy={busy}>
            {a.factorStart}
          </Button>
        </form>
      )}
      {codes && <BackupCodes codes={codes} onDone={() => setCodes(null)} />}
      {asking === "codes" && (
        <ProofDialog
          title={a.codesNew}
          body={a.codesNewBody}
          yes={a.codesNew}
          needsCode
          onProof={makeCodes}
          onClose={() => setAsking(null)}
        />
      )}
      {asking === "off" && (
        <ProofDialog
          title={a.factorStopTitle}
          body={a.factorStopBody}
          yes={a.factorStop}
          danger
          needsCode
          onProof={turnOff}
          onClose={() => setAsking(null)}
        />
      )}
    </Section>
  );
}

/** For someone who has lost the words, or whose words have been seen. Made here in the browser, like the first ones. */
function RecoveryWords({ info, onChange }: { info: AccountInfo; onChange: () => Promise<void> }) {
  const a = useT().account;
  const f = useFormat();
  const [phrase, setPhrase] = useState<string | null>(null);
  const [step, setStep] = useState<"words" | "check" | "confirm">("words");
  const stop = () => {
    setPhrase(null);
    setStep("words");
  };
  const save = async (proof: Proof) => {
    const { pub } = await deriveRecoveryKey(phrase!);
    await api("/account/recovery-words", { method: "POST", json: { ...proof, recovery_pubkey_hash: await pubKeyHash(pub) } });
    stop();
    toast(a.wordsChanged);
    await onChange();
  };
  return (
    <Section title={a.words} body={a.wordsBody}>
      {!phrase && info.words_missing && <Notice tone="warn">{a.wordsMissing}</Notice>}
      {!phrase && info.recovery_changed_at && <p>{a.wordsChangedOn(f.whenIn(info.recovery_changed_at))}</p>}
      {!phrase ? (
        <Button id={NEW_WORDS} onClick={() => setPhrase(newMnemonic())}>
          {a.wordsNew}
        </Button>
      ) : step === "words" ? (
        <Words alias={info.alias} words={phrase.split(" ")} onNext={() => setStep("check")} onBack={stop} />
      ) : (
        <CheckWords
          words={phrase.split(" ")}
          busy={false}
          error={null}
          submitLabel={a.wordsUse}
          onDone={() => setStep("confirm")}
          onBack={() => setStep("words")}
        />
      )}
      {step === "confirm" && (
        <ProofDialog
          title={a.wordsNew}
          body={a.wordsConfirm}
          yes={a.wordsUse}
          needsCode={info.second_factor}
          onProof={save}
          onClose={() => setStep("check")}
        />
      )}
    </Section>
  );
}

function SavedNotes() {
  const t = useT();
  const a = t.account;
  const f = useFormat();
  const { data, error, reload } = useLoad(() => api<SavedNote[]>("/account/voice-notes"), []);
  const [playing, setPlaying] = useState<{ id: string; url: string } | null>(null);
  const act = useAction();
  const play = (id: string) =>
    void act.run(async () => setPlaying({ id, url: (await api<{ url: string }>(`/account/voice-notes/${id}/url`)).url }));
  const remove = (id: string) =>
    void act.run(async () => {
      await api(`/account/voice-notes/${id}`, { method: "DELETE" });
      toast(a.removed);
      await reload();
    });
  return (
    <Section title={a.notes} body={a.notesBody}>
      {error ? (
        <LoadError error={error} retry={reload} />
      ) : !data ? (
        <Loading blocks={1} height="3.5rem" />
      ) : !data.length ? (
        <p>{a.notesNone}</p>
      ) : (
        <ul className="lines">
          {data.map((n) => {
            const when = f.whenIn(n.saved_at);
            return (
              <li key={n.id}>
                <span>{a.saved(when)}</span>
                {playing?.id === n.id ? (
                  <audio src={playing.url} controls autoPlay aria-label={a.saved(when)} />
                ) : (
                  <Button variant="text" small aria-label={`${a.play}: ${when}`} onClick={() => play(n.id)}>
                    {a.play}
                  </Button>
                )}
                <Button variant="text" small aria-label={`${a.remove}: ${when}`} onClick={() => remove(n.id)}>
                  {a.remove}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <ErrorNotice error={act.error} />
    </Section>
  );
}

function DeleteAccount({ info }: { info: AccountInfo }) {
  const a = useT().account;
  const nav = useNavigate();
  const [asking, setAsking] = useState(false);
  const therapist = info.role === "THERAPIST";
  const go = async (proof: Proof) => {
    await api("/account/delete", { method: "POST", json: proof });
    tokens.clear();
    clearToasts();
    nav("/", { replace: true });
    toast(a.deleted);
  };
  return (
    <Section title={a.delete} body={therapist ? a.deleteTherapist : info.track === "VERIFIED" ? a.deleteBody : a.deleteAlias}>
      {therapist && <Contact />}
      <Button variant="warn" onClick={() => setAsking(true)}>
        {a.delete}
      </Button>
      {asking && (
        <ProofDialog
          title={a.deleteTitle}
          body={a.deleteWarn}
          yes={a.deleteYes}
          danger
          needsCode={info.second_factor}
          onProof={go}
          onClose={() => setAsking(false)}
        />
      )}
    </Section>
  );
}

export default function Account() {
  const t = useT();
  const a = t.account;
  useTitle(a.title);
  const { data, error, reload } = useLoad(() => api<AccountInfo>("/account"), []);
  // The part a link from another page asked for only exists once the account has loaded.
  const { hash } = useLocation();
  const loaded = !!data;
  useEffect(() => {
    if (loaded && hash) document.getElementById(hash.slice(1))?.focus();
  }, [loaded, hash]);
  if (error)
    return (
      <Page>
        <LoadError error={error} retry={reload} />
      </Page>
    );
  if (!data)
    return (
      <Page>
        <Loading />
      </Page>
    );
  return (
    <Page>
      <div className="page-head">
        <h1>{a.title}</h1>
      </div>
      <div className="section-list">
        <Section
          title={a.alias}
          body={data.role === "THERAPIST" ? a.aliasTherapist : data.track === "VERIFIED" ? a.aliasVerified : a.aliasBody}
        >
          <p className="big-alias">
            <bdi>{data.alias}</bdi>
          </p>
        </Section>
        <SecondFactor info={data} onChange={reload} />
        {data.track === "ANONYMOUS" && <RecoveryWords info={data} onChange={reload} />}
        <ChangePassword info={data} />
        <Devices />
        {data.role === "PATIENT" && data.track === "VERIFIED" && <SavedNotes />}
        {data.role === "PATIENT" && data.consented && (
          <Section title={a.agreed} body={a.agreedBody}>
            <ul className="bullets">
              {t.checkout.consent.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </Section>
        )}
        {data.role !== "ADMIN" && <DeleteAccount info={data} />}
      </div>
    </Page>
  );
}
