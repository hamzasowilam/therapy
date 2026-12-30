import { useEffect, useState, type FormEvent } from "react";
import { ErrorNotice, Notice } from "../../components/feedback";
import { Button, Check, CheckGroup, focusInvalid, RadioGroup, TextArea, TextField } from "../../components/form";
import { useT } from "../../i18n";
import { useAuth } from "../../lib/auth";
import { askBeforeClosing } from "../../lib/exit";
import { useFormat } from "../../lib/format";
import { useAction } from "../../lib/hooks";
import { toLatinDigits } from "../../lib/phone";
import { LANGUAGES, PROFESSIONS, SPECIALTIES, type Gender, type Profession, type Profile, type ProfileInput } from "../../lib/types";
import { PromisesText } from "./Promises";

type Draft = Omit<ProfileInput, "profession" | "years_experience" | "session_price_egp"> & {
  profession: Profession | "";
  years: string;
  price: string;
};
/** What was last sent, so changes that still wait for the team are in the form as well. */
export const draftOf = (profile: Profile | null): Draft => {
  const p = profile && { ...profile, ...profile.pending_values };
  return {
    display_name: p?.display_name ?? "",
    profession: p?.profession ?? "",
    licence_number: p?.licence_number ?? "",
    bio: p?.bio ?? "",
    specialties: p?.specialties ?? [],
    languages: p?.languages ?? ["ar"],
    gender: p?.gender ?? null,
    years: p ? String(p.years_experience) : "",
    price: String(p?.session_price_egp ?? 400),
  };
};
const whole = (s: string, min: number, max: number): number | null => {
  const digits = toLatinDigits(s).trim();
  const n = /^\d+$/.test(digits) ? Number(digits) : NaN;
  return n >= min && n <= max ? n : null;
};

/** What was typed and not saved, so that a look at another page does not cost a long form. In memory only, for one login. */
let unsaved: { alias: string; draft: Draft } | null = null;

type Waiting = keyof Profile["pending_values"];
type Props = { profile: Profile | null; submitLabel: string; onSubmit: (p: ProfileInput) => Promise<void> };

export function ProfileForm({ profile, submitLabel, onSubmit }: Props) {
  const t = useT();
  const f = useFormat();
  const p = t.practice;
  const { busy, error, run } = useAction();
  const alias = useAuth((s) => s.alias) ?? "";
  const [found] = useState(() => (unsaved?.alias === alias ? unsaved.draft : null)); // from an earlier look at this page
  const [v, setV] = useState(found ?? draftOf(profile));
  const changed = JSON.stringify(v) !== JSON.stringify(draftOf(profile));
  useEffect(() => {
    if (!changed) return;
    unsaved = { alias, draft: v };
    return askBeforeClosing();
  }, [alias, changed, v]);
  const [promised, setPromised] = useState(profile !== null); // asked once, when they apply
  const [tried, setTried] = useState(false);
  const set = (x: Partial<Draft>) => setV({ ...v, ...x });
  const years = whole(v.years, 0, 70);
  const price = whole(v.price, 50, 5000);
  const ok = {
    name: v.display_name.trim().length >= 2,
    profession: v.profession !== "",
    licence: v.licence_number.trim().length >= 3,
    bio: v.bio.trim().length >= 10,
    specialties: v.specialties.length > 0,
    languages: v.languages.length > 0,
    promised,
  };
  const shown = (x: string | number | null | undefined): string =>
    x == null ? p.unsaid : (t.professions[x as Profession] ?? { female: p.female, male: p.male }[x as Gender] ?? String(x));
  const why = (good: boolean, message: string) => (tried && !good ? message : null);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    if (!Object.values(ok).every(Boolean) || v.profession === "" || years === null || price === null) return focusInvalid(e.currentTarget);
    const { years: _y, price: _p, ...rest } = v;
    const input: ProfileInput = {
      ...rest,
      profession: v.profession,
      display_name: v.display_name.trim(),
      licence_number: v.licence_number.trim(),
      bio: v.bio.trim(),
      years_experience: years,
      session_price_egp: price,
    };
    void run(async () => {
      await onSubmit(input);
      unsaved = null;
      setV({ ...v, display_name: input.display_name, licence_number: input.licence_number, bio: input.bio });
    });
  };
  const discard = (
    <Button
      small
      variant="text"
      onClick={() => {
        unsaved = null;
        setV(draftOf(profile));
      }}
    >
      {p.discard}
    </Button>
  );
  return (
    <form className="stack form" noValidate onSubmit={submit}>
      {found && changed && (
        <Notice tone="warn">
          <p>{p.unsavedFound}</p>
          <div>{discard}</div>
        </Notice>
      )}
      <TextField
        label={p.name}
        value={v.display_name}
        onChange={(e) => set({ display_name: e.target.value })}
        error={why(ok.name, p.nameBad)}
        maxLength={120}
        dir="auto"
        required
      />
      <RadioGroup<Profession | "">
        legend={p.profession}
        value={v.profession}
        onChange={(profession) => set({ profession })}
        options={PROFESSIONS.map((x) => ({ value: x, label: t.professions[x] }))}
        error={why(ok.profession, p.needOne)}
      />
      <TextField
        label={p.licence}
        value={v.licence_number}
        onChange={(e) => set({ licence_number: e.target.value })}
        error={why(ok.licence, p.licenceBad)}
        maxLength={40}
        dir="ltr"
        required
      />
      <TextArea
        label={p.bio}
        hint={p.bioHint}
        value={v.bio}
        onChange={(e) => set({ bio: e.target.value })}
        error={why(ok.bio, p.bioBad)}
        maxLength={2000}
        rows={5}
        dir="auto"
        required
      />
      <CheckGroup
        legend={p.specialties}
        value={v.specialties}
        onChange={(specialties) => set({ specialties })}
        options={SPECIALTIES.map((s) => ({ value: s, label: t.specialties[s] }))}
        error={why(ok.specialties, p.needOne)}
      />
      <CheckGroup
        legend={p.languagesLabel}
        value={v.languages}
        onChange={(languages) => set({ languages })}
        options={LANGUAGES.map((l) => ({ value: l, label: t.languages[l] }))}
        error={why(ok.languages, p.needOne)}
      />
      <RadioGroup<Gender | "">
        legend={p.gender}
        hint={p.genderHint}
        value={v.gender ?? ""}
        onChange={(g) => set({ gender: g || null })}
        options={[
          { value: "female", label: p.female },
          { value: "male", label: p.male },
          { value: "", label: p.unsaid },
        ]}
      />
      <div className="two">
        <TextField
          label={p.years}
          inputMode="numeric"
          value={v.years}
          onChange={(e) => set({ years: e.target.value })}
          error={why(years !== null, p.yearsBad)}
          required
        />
        <TextField
          label={p.price}
          inputMode="numeric"
          value={v.price}
          onChange={(e) => set({ price: e.target.value })}
          hint={price === null ? undefined : p.priceHint(f.egp(price * 85))}
          error={why(price !== null, p.priceBad)}
          required
        />
      </div>
      {profile?.verification_status === "VERIFIED" && <p className="small soft">{p.checked}</p>}
      {!profile && (
        <section className="stack consent">
          <h2>{p.promises}</h2>
          <PromisesText />
          <Check
            label={<strong>{p.promisesAgree}</strong>}
            checked={promised}
            onChange={(e) => setPromised(e.target.checked)}
            error={why(promised, p.promisesNeeded)}
          />
        </section>
      )}
      {/* beside the button, where someone is when they have just saved */}
      {profile && profile.pending_changes.length > 0 && (
        <Notice tone="warn">
          <p>{p.pending}</p>
          <ul className="bullets">
            {profile.pending_changes.map((k) => (
              <li key={k}>
                {p.fields[k] ?? k}
                {k in profile.pending_values && (
                  <>
                    : <bdi>{p.fromTo(shown(profile[k as Waiting]), shown(profile.pending_values[k as Waiting]))}</bdi>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Notice>
      )}
      <ErrorNotice error={error} />
      {changed && (
        <div className="row">
          <p className="small soft">{p.unsaved}</p>
          {discard}
        </div>
      )}
      <Button type="submit" variant="primary" busy={busy} busyLabel={p.submitting}>
        {submitLabel}
      </Button>
    </form>
  );
}
