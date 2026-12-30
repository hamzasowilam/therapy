import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { Empty, ErrorNotice, LoadError, Loading, Notice } from "../components/feedback";
import { Button, RadioGroup } from "../components/form";
import { Icon } from "../components/Icon";
import { Monogram } from "../components/Monogram";
import { Page } from "../components/Shell";
import { useLang, useT } from "../i18n";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { serverNow } from "../lib/clock";
import { useFormat } from "../lib/format";
import { useAction, useLoad, useTitle } from "../lib/hooks";
import { groupByDay, partOfDay } from "../lib/schedule";
import { professionOf, therapistWords, topicsOf } from "../lib/words";
import type { Booking, Slot, Therapist } from "../lib/types";

const DAY_MS = 86_400_000;
export const refundable = (startsAt: string): boolean => Date.parse(startsAt) - serverNow() > DAY_MS;

/** Moves down the page without adding a step to the browser's history: Back, and leaving the site, count those steps. */
const toTimes = (): void => {
  const heading = document.getElementById("times");
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView();
};

function Profile({ therapist: x, next }: { therapist: Therapist; next: Slot | undefined }) {
  const t = useT();
  const f = useFormat();
  const p = therapistWords(t, x);
  const topics = topicsOf(x.specialties);
  return (
    <section className="profile-main stack">
      <div className="profile-head">
        <Monogram name={x.display_name} seed={x.id} />
        <div className="stack">
          <h1>{x.display_name}</h1>
          <p>{f.list([...(x.profession ? [professionOf(t, x)] : []), t.common.years(x.years_experience)])}</p>
        </div>
      </div>
      {/* on a phone the times are further down: the price and the soonest one come first */}
      <div className="profile-brief">
        <p>
          {f.list([f.egp(x.session_price_piasters), t.directory.perSession])}
          <br />
          {next ? `${t.directory.next}: ${f.whenIn(next.starts_at)}` : t.directory.noSlots}
        </p>
        {next && (
          <Button variant="primary" onClick={toTimes}>
            {p.times}
          </Button>
        )}
      </div>
      {x.profession === "psychiatrist" && <p>{p.noPrescriptions}</p>}
      <p className="check-line">
        <Icon name="check" size={14} />
        {x.checked_at ? p.verifiedOn(f.dayMonthYear(x.checked_at)) : p.verified}
      </p>
      <section className="stack">
        <h2 className="sr-only">{p.ownWords}</h2>
        <p className="profile-bio" dir="auto">
          {x.bio || p.noBio}
        </p>
      </section>
      <dl className="facts">
        {topics.length > 0 && (
          <div>
            <dt>{p.helps}</dt>
            <dd>{f.list(topics.map((s) => t.specialties[s]))}</dd>
          </div>
        )}
        <div>
          <dt>{p.speaks}</dt>
          <dd>{f.list(x.languages.map((l) => t.languages[l]))}</dd>
        </div>
        {x.gender && (
          <div>
            <dt>{p.gender}</dt>
            <dd>{p[x.gender]}</dd>
          </div>
        )}
        <div>
          <dt>{p.experience}</dt>
          <dd>{t.common.years(x.years_experience)}</dd>
        </div>
        <div className="profile-price">
          <dt>{p.price}</dt>
          <dd>{f.list([f.egp(x.session_price_piasters), t.directory.perSession])}</dd>
        </div>
      </dl>
      <p className="small soft">{p.checkedNote}</p>
      {/* the same text they agree to at checkout, here without a clock running */}
      <details className="fold">
        <summary>{t.checkout.consentTitle}</summary>
        <ul className="bullets">
          {t.checkout.consent.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function Booker({ therapist: x, slots, reload }: { therapist: Therapist; slots: Slot[]; reload: () => Promise<void> }) {
  const t = useT();
  const f = useFormat();
  const p = therapistWords(t, x);
  const nav = useNavigate();
  const { alias, role } = useAuth();
  const lang = useLang((s) => s.lang);
  const lost = (useLocation().state as { lost?: boolean } | null)?.lost; // the time they wanted went while they signed up
  const days = useMemo(() => groupByDay(slots), [slots]);
  const [chosen, setChosen] = useState("");
  const [pickedDay, setPickedDay] = useState("");
  const slot = slots.find((s) => s.id === chosen);
  const [day, times] = days.find(([key]) => key === pickedDay) ?? days[0] ?? ["", []];
  const { busy, error, run } = useAction();

  const hold = () => {
    if (!slot) return;
    if (!alias)
      return void nav("/signup", { state: { from: `/therapists/${x.id}`, slotId: slot.id, at: slot.starts_at, who: x.display_name } });
    void run(async () => {
      try {
        const b = await api<Booking>("/bookings", { method: "POST", json: { slot_id: slot.id } });
        nav(`/checkout/${b.id}`);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          setChosen("");
          await reload();
        }
        throw e;
      }
    });
  };

  if (!days.length)
    return (
      <section className="panel stack booker" aria-labelledby="times">
        <h2 id="times">{p.noTimes}</h2>
        <p>{p.noTimesBody}</p>
        <div>
          <Link className="btn btn-secondary" to="/therapists">
            {p.more}
          </Link>
        </div>
      </section>
    );
  return (
    <section className="panel stack booker" aria-labelledby="times">
      <h2 id="times" tabIndex={-1}>
        {p.times}
      </h2>
      {lost && <Notice tone="warn">{p.lost}</Notice>}
      <div className="days">
        <RadioGroup
          legend={<span className="sr-only">{p.day}</span>}
          value={day}
          onChange={(d) => {
            setPickedDay(d);
            setChosen("");
          }}
          options={days.map(([key, [first]]) => ({
            value: key,
            label: (
              <>
                <small>{f.weekday(first.starts_at)}</small>
                <b>{new Date(first.starts_at).getDate()}</b>
                <small>{f.month(first.starts_at)}</small>
              </>
            ),
          }))}
        />
      </div>
      <div className="times">
        <RadioGroup
          legend={f.day(times[0].starts_at)}
          value={chosen}
          onChange={setChosen}
          options={times.map((s) => ({ value: s.id, label: f.time(s.starts_at), group: p[partOfDay(s.starts_at)] }))}
        />
      </div>
      <p className="small soft">{f.zoneNote()}</p>
      <div aria-live="polite" className="stack small">
        {!x.languages.includes(lang) && <Notice tone="warn">{p.otherLanguage(f.list(x.languages.map((l) => t.languages[l])))}</Notice>}
        {slot && !refundable(slot.starts_at) && <Notice tone="warn">{p.soonNote}</Notice>}
      </div>
      <ErrorNotice error={error} />
      {role && role !== "PATIENT" ? (
        <Notice tone="warn">{p.patientsOnly}</Notice>
      ) : (
        <Button variant="primary" block disabled={!slot} busy={busy} busyLabel={p.holding} onClick={hold}>
          {alias ? p.hold : t.common.continue}
        </Button>
      )}
      <p className="soft small" aria-live="polite">
        {!slot ? p.pick : !alias ? p.loginNote : refundable(slot.starts_at) ? p.holdNote : p.holdShort}
      </p>
    </section>
  );
}

export default function TherapistPage() {
  const t = useT();
  const p = t.therapist;
  useTitle(p.pageTitle); // never the name: it would stay in the browser's history
  const { id } = useParams();
  const { data, error, reload } = useLoad(async () => {
    const [therapist, slots] = await Promise.all([
      api<Therapist>(`/therapists/${id}`, { auth: false }),
      api<Slot[]>(`/therapists/${id}/slots`, { auth: false }),
    ]);
    return { therapist, slots };
  }, [id]);

  if (error instanceof ApiError && [404, 422].includes(error.status))
    return (
      <Page narrow>
        <Empty page title={p.missingTitle}>
          <p>{p.missingBody}</p>
          <Link className="btn btn-primary" to="/therapists">
            {p.more}
          </Link>
        </Empty>
      </Page>
    );
  if (error)
    return (
      <Page>
        <LoadError error={error} retry={reload} />
      </Page>
    );
  if (!data)
    return (
      <Page>
        <Loading blocks={2} height="14rem" />
      </Page>
    );
  return (
    <Page>
      <div className="profile">
        <Profile therapist={data.therapist} next={data.slots[0]} />
        <Booker therapist={data.therapist} slots={data.slots} reload={reload} />
      </div>
    </Page>
  );
}
