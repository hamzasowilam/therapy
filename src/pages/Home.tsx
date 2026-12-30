import { useState } from "react";
import { Link } from "react-router";
import { Loading } from "../components/feedback";
import { Button } from "../components/form";
import { Icon } from "../components/Icon";
import { Photo } from "../components/Photo";
import { TherapistRow } from "../components/TherapistRow";
import { useLang, useT } from "../i18n";
import { randomAlias } from "../lib/alias";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { applyFilters, NO_FILTERS } from "../lib/directory";
import { useLoad, useTitle } from "../lib/hooks";
import { serverNow } from "../lib/clock";
import { useFormat } from "../lib/format";
import type { Booking, DirectoryEntry } from "../lib/types";

function AliasSection() {
  const t = useT();
  const h = t.home;
  const lang = useLang((s) => s.lang);
  const { alias: mine } = useAuth();
  const [picked, setPicked] = useState({ lang, alias: randomAlias(lang) });
  if (picked.lang !== lang) setPicked({ lang, alias: randomAlias(lang) }); // a new language gets a name in that language
  return (
    <section className="wrap band statement">
      <div>
        <p className="statement-lead">{h.aliasLead}</p>
        <div className="try-alias">
          <p className="soft">{mine ? t.nav.loggedInAs : h.aliasIntro}</p>
          <p className="try-name" aria-live="polite">
            <bdi>{mine ?? picked.alias}</bdi>
          </p>
          {!mine && (
            <div className="row">
              <Link className="btn btn-secondary" to="/signup" state={{ alias: picked.alias }}>
                {h.use}
              </Link>
              <Button variant="text" onClick={() => setPicked({ lang, alias: randomAlias(lang) })}>
                {h.another}
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** The people behind the promise: whoever is free soonest. Left out if the list cannot be loaded. */
function FreeSoonest() {
  const h = useT().home;
  const { data, error } = useLoad(() => api<DirectoryEntry[]>("/therapists", { auth: false }), []);
  const free =
    data &&
    applyFilters(
      data.filter((x) => x.next_slot),
      NO_FILTERS,
      () => "",
    ).slice(0, 4);
  if (error || free?.length === 0) return null;
  return (
    <section className="wrap band" aria-labelledby="free">
      <div className="band-head">
        <h2 id="free">{h.freeTitle}</h2>
        <Link className="btn btn-secondary" to="/therapists">
          {h.freeAll}
        </Link>
      </div>
      {free ? (
        <ul className="t-list">
          {free.map((x) => (
            <TherapistRow key={x.id} level="h3" therapist={x} nextSlot={x.next_slot} />
          ))}
        </ul>
      ) : (
        <Loading blocks={4} height="7.5rem" />
      )}
    </section>
  );
}

/** Each answer gets a mark as well as words, so the table can be read at a glance: a tick for yes, a dash for no and a
 *  half-filled circle for something that is held, but not for long or not in full. */
function Answer({ text }: { text: string }) {
  const h = useT().home;
  const mark = text.startsWith(h.whoYes) ? "check" : text.startsWith(h.whoNo) ? "minus" : "partly";
  return (
    <span className={`check-line ${mark === "minus" ? "check-line-no" : ""}`}>
      <Icon name={mark} size={14} />
      <span>{text}</span>
    </span>
  );
}

function WhoSeesWhat() {
  const h = useT().home;
  return (
    <section className="who-band on-olive" id="privacy" aria-labelledby="who">
      <div className="wrap band">
        <div className="band-head">
          <h2 id="who">{h.whoTitle}</h2>
          <p>{h.whoLead}</p>
        </div>
        <table className="who">
          <thead>
            <tr>
              <td />
              {h.whoCols.slice(1).map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {h.whoRows.map(([what, ...cells]) => (
              <tr key={what}>
                <th scope="row">{what}</th>
                {cells.map((c, i) => (
                  <td key={i} data-col={h.whoCols[i + 1]}>
                    <Answer text={c} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** For a client who is logged in. Only the time: whoever is beside them may read it too. */
function NextOne() {
  const s = useT().sessions;
  const f = useFormat();
  const { data } = useLoad(() => api<Booking[]>("/bookings"), []);
  const next = data
    ?.filter((b) => ["PAID_ESCROW", "IN_PROGRESS"].includes(b.status) && !b.refund_requested && Date.parse(b.closes_at) > serverNow())
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0];
  if (!next) return null;
  return (
    <div className="hero-next">
      <p>
        {next.can_join ? s.now : s.next}
        <br />
        <strong>{f.when(next.starts_at)}</strong>
      </p>
      <Link className="btn btn-secondary" to={next.can_join ? `/session/${next.id}` : "/bookings"}>
        {next.can_join ? s.join : s.pageTitle}
      </Link>
    </div>
  );
}

export default function Home() {
  const client = useAuth((s) => s.role === "PATIENT");
  const h = useT().home;
  useTitle();
  return (
    <main id="main" tabIndex={-1}>
      <section className="hero on-olive">
        <Photo name="wide" phone="tall" className="hero-photo mirror" first />
        <div className="wrap hero-in">
          <h1>{h.title}</h1>
          <div className="hero-copy">
            <p>{h.lead}</p>
            <Link className="btn btn-primary btn-large" to="/match">
              {h.match}
            </Link>
            {client && <NextOne />}
          </div>
        </div>
      </section>

      <AliasSection />
      <FreeSoonest />
      <WhoSeesWhat />

      <section className="wrap band steps-band">
        <h2>{h.stepsTitle}</h2>
        <ol className="steps">
          {h.steps.map(([title, body]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="wrap band split">
        <h2>{h.faqTitle}</h2>
        <div className="faq">
          {h.faq.map(([q, a]) => (
            <details key={q} className="fold">
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="wrap">
        <div className="join-band" id="therapists">
          <div>
            <h2>{h.therapistTitle}</h2>
            <p>{h.therapistBody}</p>
            <ul className="bullets">
              {h.therapistTerms.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
          <Link className="btn btn-secondary" to="/signup?type=therapist">
            {h.therapistCta}
          </Link>
        </div>
      </section>
    </main>
  );
}
