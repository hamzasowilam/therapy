import { Written } from "../../components/Written";
import { useState, type ReactNode } from "react";
import { Link, useLocation, useParams } from "react-router";
import { Dialog, ErrorNotice, LoadError, Loading, Notice, Status, toast } from "../../components/feedback";
import { Button, Check, focusInvalid, TextField } from "../../components/form";
import { Page } from "../../components/Shell";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useAction, useFocusOn, useLoad, useTitle } from "../../lib/hooks";
import type { AdminTherapist, DocKind } from "../../lib/types";
import { professionOf } from "../../lib/words";
import { TO_REJECT, TO_SEND_BACK } from "./presets";
import { Facts, ReasonDialog, useConfirmed } from "./shared";
import { TONE } from "./Therapists";

type Deciding = "verify" | "reject" | "decline" | "reopen" | "suspend" | "reinstate" | "approve" | "refuse" | "licence";

function DocumentButtons({
  who,
  kinds,
  pending,
  opened,
  onOpened,
}: {
  who: AdminTherapist;
  kinds: DocKind[];
  pending?: boolean;
  opened: string[];
  onOpened: (kind: DocKind) => void;
}) {
  const a = useT().admin;
  const { busy, error, run } = useAction();
  const open = (kind: DocKind) => {
    const tab = window.open("", "_blank"); // opened inside the click, or the browser blocks it
    void run(async () => {
      try {
        const { url } = await api<{ url: string }>(`/admin/therapists/${who.id}/docs/${kind}${pending ? "?pending=true" : ""}`);
        if (tab) {
          tab.opener = null;
          tab.location.replace(url);
        } else location.assign(url);
        onOpened(kind);
      } catch (e) {
        tab?.close();
        throw e;
      }
    });
  };
  return (
    <>
      <div className="row">
        {kinds.map((k) => (
          <span key={k} className="row">
            <Button disabled={busy} onClick={() => open(k)}>
              {k === "license" ? a.openLicense : a.openSyndicate}
            </Button>
            {opened.includes(k) && <Status tone="ok">{a.opened}</Status>}
          </span>
        ))}
      </div>
      <ErrorNotice error={error} />
    </>
  );
}

function Changes({ who, onDecide }: { who: AdminTherapist; onDecide: (what: Deciding) => void }) {
  const t = useT();
  const a = t.admin;
  const [opened, setOpened] = useState<string[]>([]);
  const changes = Object.entries(who.pending_changes ?? {});
  const docs = changes.flatMap(([k]) =>
    k === "syndicate_id_doc_key" ? ["syndicate_id"] : k === "license_doc_key" ? ["license"] : [],
  ) as DocKind[];
  const show = (k: string, v: unknown): string =>
    k === "profession" ? (t.professions[v as keyof typeof t.professions] ?? "") : String(v ?? "");
  return (
    <section className="panel stack">
      <h2>{a.changesTitle}</h2>
      <Facts
        rows={changes
          .filter(([k]) => !k.endsWith("_doc_key"))
          .map(([k, v]) => [
            t.practice.fields[k] ?? k,
            <>
              {a.now}: <bdi>{show(k, who[k as keyof AdminTherapist])}</bdi>
              <br />
              {a.wanted}:{" "}
              <strong>
                <bdi>{show(k, v)}</bdi>
              </strong>
            </>,
          ])}
      />
      {docs.length > 0 && <DocumentButtons who={who} kinds={docs} pending opened={opened} onOpened={(k) => setOpened([...opened, k])} />}
      <div className="row">
        <Button variant="primary" disabled={!docs.every((d) => opened.includes(d))} onClick={() => onDecide("approve")}>
          {a.approve}
        </Button>
        <Button onClick={() => onDecide("refuse")}>{a.refuse}</Button>
      </div>
    </section>
  );
}

/** After a decision, the way on to whoever has waited longest. */
function NextInQueue({ queue, after }: { queue: "applications" | "changes"; after: string }) {
  const a = useT().admin;
  const query = queue === "applications" ? "status=UNDER_REVIEW" : "status=VERIFIED&changes=true";
  const { data } = useLoad(() => api<AdminTherapist[]>(`/admin/therapists?${query}`), [query, after]);
  const others = (data ?? []).filter((x) => x.id !== after);
  const next = others[0];
  if (!next) return null;
  return (
    <div>
      <Link className="btn btn-primary" to={`/admin/therapists/${next.id}`} state={{ tab: queue }}>
        {(queue === "applications" ? a.next : a.nextChanges)(others.length)}
      </Link>
    </div>
  );
}

/** The date printed on the licence, so that somebody is told before it runs out. Leaving it empty could be a slip, so
 *  that a licence has no date is ticked. */
type Until = { day: string; none: boolean };
const NOT_SAID: Until = { day: "", none: false };
const said = (u: Until) => u.none || !!u.day;
const untilOf = (u: Until) => (u.none ? { no_end_date: true } : { licence_until: u.day });
function LicenceUntil({ value, onChange, tried }: { value: Until; onChange: (u: Until) => void; tried: boolean }) {
  const a = useT().admin;
  return (
    <>
      <TextField
        type="date"
        label={a.licenceUntil}
        hint={a.licenceUntilHint}
        value={value.day}
        onChange={(e) => onChange({ day: e.target.value, none: false })}
        error={tried && !said(value) ? a.licenceBad : null}
      />
      <Check label={a.licenceNone} checked={value.none} onChange={(e) => onChange({ day: "", none: e.target.checked })} />
    </>
  );
}

/** The last look before clients can find them. */
type VerifyProps = { who: AdminTherapist; onClose: () => void; onYes: (until: Until) => Promise<void> };
function VerifyDialog({ who, onClose, onYes }: VerifyProps) {
  const t = useT();
  const a = t.admin;
  const { busy, error, run } = useAction();
  const { confirmed, fields } = useConfirmed();
  const [until, setUntil] = useState(NOT_SAID);
  const [tried, setTried] = useState(false);
  const send = (form: HTMLFormElement) => {
    setTried(true);
    if (!said(until)) return focusInvalid(form);
    void run(() => confirmed(() => onYes(until)));
  };
  return (
    <Dialog
      title={a.verifyTitle(who.display_name)}
      onClose={onClose}
      onSubmit={send}
      actions={
        <>
          <Button type="submit" variant="primary" busy={busy}>
            {a.verify}
          </Button>
          <Button onClick={onClose}>{t.common.cancel}</Button>
        </>
      }
    >
      <p>{a.verifyBody}</p>
      <Facts
        rows={[
          [a.legalName, <bdi>{who.legal_name}</bdi>],
          [t.practice.profession, professionOf(t, who)],
          [a.licence, <span className="ltr">{who.licence_number}</span>],
        ]}
      />
      <LicenceUntil value={until} onChange={setUntil} tried={tried} />
      {fields}
      <ErrorNotice error={error} />
    </Dialog>
  );
}

/** A page of its own for each therapist: what was opened for one must never count for the next. */
export default function TherapistReview() {
  const { id } = useParams();
  return <Review key={id} id={id!} />;
}

function Review({ id }: { id: string }) {
  const t = useT();
  const a = t.admin;
  const f = useFormat();
  useTitle(a.title);
  const { data: x, error, reload } = useLoad(() => api<AdminTherapist>(`/admin/therapists/${id}`), [id]);
  const [opened, setOpened] = useState<DocKind[]>([]);
  const [deciding, setDeciding] = useState<Deciding | null>(null);
  const [until, setUntil] = useState(NOT_SAID);
  const from = (useLocation().state as { tab?: string } | null)?.tab;
  const [decided, setDecided] = useState<"applications" | "changes" | null>(null);
  const [changes, setChanges] = useState(0);
  const heading = useFocusOn(changes);
  if (error)
    return (
      <Page>
        <LoadError error={error} retry={reload} />
      </Page>
    );
  if (!x)
    return (
      <Page>
        <Loading />
      </Page>
    );

  const act = async (path: string, done: (r: { sessions_cancelled?: number }) => string, json: unknown = {}) => {
    const r = await api<{ sessions_cancelled?: number }>(`/admin/therapists/${x.id}/${path}`, { method: "POST", json });
    toast(done(r));
    setDeciding(null);
    // whichever way somebody came here, the next one waits in the queue that this decision belongs to
    if (path === "changes") setDecided("changes");
    if ((path === "verify" || path === "reject") && x.verification_status === "UNDER_REVIEW") setDecided("applications");
    await reload();
    setChanges((n) => n + 1);
  };
  const docs = (
    [
      ["syndicate_id", x.has_syndicate_doc],
      ["license", x.has_license_doc],
    ] as [DocKind, boolean][]
  ).flatMap(([k, has]) => (has ? [k] : []));
  const status = x.verification_status;
  const ready = docs.length === 2 && docs.every((d) => opened.includes(d));
  const queue = from === "applications" || from === "changes";
  const openReports = (x.reports ?? []).filter((r) => !r.resolved_at).length;
  const list = `/admin${from ? `?tab=${from}` : ""}`;
  const toCancel = x.upcoming_sessions + (x.running_session ? 1 : 0);
  const close = () => setDeciding(null);
  const newLicence = ["license_doc_key", "licence_number"].some((k) => k in (x.pending_changes ?? {}));
  return (
    <Page>
      <div className="page-head">
        <p>
          <Link to={list}>{queue ? a.queues[from] : from === "directory" ? a.directory : from === "log" ? a.log : a.title}</Link>
        </p>
        <h1 ref={heading} tabIndex={-1} className="no-ring">
          <bdi>{x.display_name}</bdi>
        </h1>
        <p>
          <Status tone={TONE[status]}>{t.verification[status]}</Status>
        </p>
        {decided && <NextInQueue queue={decided} after={x.id} />}
      </div>
      <div className="stack stack-wide">
        {x.rejection_reason && status !== "VERIFIED" && (
          <Notice tone="warn">
            <Written text={x.rejection_reason} />
          </Notice>
        )}
        {x.pending_changes && <Changes who={x} onDecide={setDeciding} />}
        <div className="case">
          <div>
            {x.bio && <p dir="auto">{x.bio}</p>}
            <h2 className="spaced">{a.documents}</h2>
            {docs.length < 2 && (
              <p>
                <Status tone="warn">{a.docMissing}</Status>
              </p>
            )}
            <DocumentButtons who={x} kinds={docs} opened={opened} onOpened={(k) => setOpened([...opened, k])} />
            {status === "UNDER_REVIEW" && !ready && docs.length === 2 && <p className="soft">{a.verifyFirst}</p>}
            <div className="row">
              {status === "UNDER_REVIEW" && (
                <Button variant="primary" disabled={!ready} onClick={() => setDeciding("verify")}>
                  {a.verify}
                </Button>
              )}
              {status === "UNDER_REVIEW" && (
                <>
                  <Button onClick={() => setDeciding("reject")}>{a.reject}</Button>
                  <Button variant="text" onClick={() => setDeciding("decline")}>
                    {a.decline}
                  </Button>
                </>
              )}
              {status === "SUSPENDED" && (
                <Button variant="primary" onClick={() => setDeciding("reinstate")}>
                  {a.reinstate}
                </Button>
              )}
              {status === "VERIFIED" && (
                <Button variant="warn" onClick={() => setDeciding("suspend")}>
                  {a.suspend}
                </Button>
              )}
              {status === "DECLINED" && <Button onClick={() => setDeciding("reopen")}>{a.reopen}</Button>}
            </div>
            {status === "VERIFIED" && <p className="small soft">{a.bookableBody}</p>}
          </div>
          <Facts
            rows={[
              ...(x.legal_name ? [[a.legalName, <bdi>{x.legal_name}</bdi>] as [string, ReactNode]] : []),
              [t.practice.profession, professionOf(t, x)],
              [a.licence, <span className="ltr">{x.licence_number}</span>],
              ...(x.licence_checked_at ? [[a.licenceChecked, f.dayMonthYear(x.licence_checked_at)] as [string, ReactNode]] : []),
              ...(x.licence_checked_at
                ? [
                    [
                      a.licenceUntil,
                      <>
                        {x.licence_until ? f.dayMonthYear(x.licence_until) : a.licenceNoEnd}
                        <br />
                        <Button small variant="text" onClick={() => setDeciding("licence")}>
                          {a.licenceFix}
                        </Button>
                      </>,
                    ] as [string, ReactNode],
                  ]
                : []),
              [t.practice.years, x.years_experience],
              [a.price, f.egp(x.session_price_piasters)],
              [a.helpsWith, f.list(x.specialties.map((s) => t.specialties[s]))],
              [t.practice.languagesLabel, f.list(x.languages.map((l) => t.languages[l]))],
              [a.joinedOn, f.when(x.created_at)],
              ...(x.submitted_at ? [[a.submitted, f.when(x.submitted_at)] as [string, string]] : []),
              ...(x.reviewed_at
                ? [[a.reviewed, `${f.when(x.reviewed_at)}${x.reviewed_by ? ` (${x.reviewed_by})` : ""}`] as [string, string]]
                : []),
              [a.upcoming, x.upcoming_sessions],
            ]}
          />
        </div>
        <section>
          <h2>{a.reports}</h2>
          {x.reports?.length ? (
            <ul className="lines">
              {x.reports.map((r) => (
                <li key={r.id}>
                  <span>
                    <strong>{r.kind === "conduct" ? a.conduct : t.disputeReasons[r.reason_code]}</strong>
                    <br />
                    {a.session}: {f.when(r.session_at)}
                    {r.result && (
                      <>
                        <br />
                        {a.results[r.result]}
                      </>
                    )}
                    {r.resolution && (
                      <>
                        <br />
                        <span dir="auto">{r.resolution}</span>
                      </>
                    )}
                  </span>
                  {r.resolved_at ? (
                    <Status>{a.decided}</Status>
                  ) : (
                    <Link to={`/admin?tab=${r.kind === "conduct" ? "safety" : "refunds"}`}>{a.reportOpen}</Link>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>{a.reportsNone}</p>
          )}
        </section>
        {!!x.history?.length && (
          <section>
            <h2>{a.history}</h2>
            <ul className="lines">
              {x.history.map((h, i) => (
                <li key={i}>
                  <span>
                    <strong>{a.actions[h.action] ?? h.action}</strong>
                    {h.reason && (
                      <>
                        <br />
                        <span dir="auto">{h.reason}</span>
                      </>
                    )}
                  </span>
                  <span className="small soft">
                    <bdi>{h.by}</bdi>, {f.when(h.at)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {deciding === "verify" && (
        <VerifyDialog
          who={x}
          onClose={close}
          onYes={(date) => act("verify", () => a.verified(x.display_name), { version: x.version, ...untilOf(date) })}
        />
      )}
      {deciding === "licence" && (
        <ReasonDialog
          title={a.licenceFixTitle(x.display_name)}
          yes={a.licenceFix}
          ready={said(until)}
          onClose={close}
          onSend={(reason) => act("licence", () => a.licenceFixed, { reason, ...untilOf(until) })}
        >
          {(tried) => (
            <>
              <p>{a.licenceFixBody}</p>
              <LicenceUntil value={until} onChange={setUntil} tried={tried} />
            </>
          )}
        </ReasonDialog>
      )}
      {deciding === "reject" && (
        <ReasonDialog
          title={a.rejectTitle(x.display_name)}
          yes={a.reject}
          presets={TO_SEND_BACK}
          label={a.message}
          hint=""
          onClose={close}
          onSend={(reason) => act("reject", () => a.rejected, { reason })}
        >
          <p>
            {a.rejectBody} {a.sendBackNote}
          </p>
        </ReasonDialog>
      )}
      {deciding === "decline" && (
        <ReasonDialog
          danger
          title={a.declineTitle(x.display_name)}
          yes={a.decline}
          presets={TO_REJECT}
          label={a.message}
          hint=""
          onClose={close}
          onSend={(reason) => act("reject", () => a.declined, { reason, final: true })}
        >
          <p>{a.declineBody}</p>
        </ReasonDialog>
      )}
      {deciding === "reopen" && (
        <ReasonDialog
          title={a.reopenTitle(x.display_name)}
          yes={a.reopen}
          label={a.message}
          hint=""
          onClose={close}
          onSend={(reason) => act("reject", () => (docs.length === 2 ? a.reopenedReady : a.reopened), { reason })}
        >
          <p>{docs.length === 2 ? a.reopenBodyReady : a.reopenBody}</p>
        </ReasonDialog>
      )}
      {deciding === "reinstate" && (
        <ReasonDialog
          title={a.reinstateTitle(x.display_name)}
          yes={a.reinstate}
          onClose={close}
          onSend={(reason) => act("verify", () => a.reinstated(x.display_name), { reason })}
        >
          <p>{a.reinstateBody}</p>
          {openReports > 0 && <Notice tone="warn">{a.reportsOpen(openReports)}</Notice>}
        </ReasonDialog>
      )}
      {deciding === "suspend" && (
        <ReasonDialog
          danger
          title={a.suspendTitle(x.display_name)}
          yes={a.suspend}
          onClose={close}
          onSend={(reason) => act("suspend", (r) => a.suspended(r.sessions_cancelled ? a.sessions(r.sessions_cancelled) : ""), { reason })}
        >
          <p>
            {a.suspendBody} {a.suspendSees}
          </p>
          <p>{toCancel ? `${a.suspendCancels(a.sessions(toCancel))} ${a.suspendGone}` : a.suspendNothing}</p>
          {x.running_session && <Notice tone="warn">{a.suspendLive(f.time(x.running_session))}</Notice>}
        </ReasonDialog>
      )}
      {(deciding === "approve" || deciding === "refuse") && (
        <ReasonDialog
          title={deciding === "approve" ? a.approveTitle(x.display_name) : a.refuseTitle(x.display_name)}
          yes={deciding === "approve" ? a.approve : a.refuse}
          ready={deciding === "refuse" || !newLicence || said(until)}
          onClose={close}
          onSend={(reason) =>
            act("changes", () => (deciding === "approve" ? a.approved : a.refused), {
              approve: deciding === "approve",
              reason,
              ...(deciding === "approve" && newLicence ? untilOf(until) : {}),
              version: x.version,
            })
          }
        >
          {(tried) => (
            <>
              <p>{deciding === "approve" ? a.approveBody : a.refuseBody}</p>
              {deciding === "approve" && newLicence && <LicenceUntil value={until} onChange={setUntil} tried={tried} />}
            </>
          )}
        </ReasonDialog>
      )}
    </Page>
  );
}
