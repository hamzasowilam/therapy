import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { Dialog, Empty, ErrorNotice, LoadError, Loading, Notice, Status, toast } from "../components/feedback";
import { Button, Check, focusInvalid, RadioGroup, TextArea } from "../components/form";
import { CallLine } from "../components/Crisis";
import { Contact } from "../components/Contact";
import { Monogram } from "../components/Monogram";
import { ReleaseDialog } from "../components/ReleaseDialog";
import { Page } from "../components/Shell";
import { Takeaway } from "../components/Takeaway";
import { TeamMessages } from "../components/TeamMessages";
import { currentDict, useLang, useT, type Dict } from "../i18n";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { serverNow } from "../lib/clock";
import { useFormat } from "../lib/format";
import { useAction, useFocusOn, useLoad, usePoll, useTitle } from "../lib/hooks";
import { downloadCalendar } from "../lib/ics";
import { NUMBERS } from "../lib/numbers";
import { DISPUTE_REASONS, type Account, type Booking, type BookingStatus, type DisputeReason } from "../lib/types";
import { PAYING } from "./Checkout";

type Tone = "ok" | "warn" | "danger";
const TONE: Partial<Record<BookingStatus, Tone>> = { PAID_ESCROW: "ok", IN_PROGRESS: "ok", LOCKED: "warn" };
const isHeld = (b: Booking) => b.status === "LOCKED" && Date.parse(b.lock_expires_at) > serverNow();
const isLive = (b: Booking) => (["PAID_ESCROW", "IN_PROGRESS"].includes(b.status) && !b.refund_requested) || isHeld(b);

const canAskToCancel = (b: Booking) => b.can_cancel || b.can_cancel_late;

type Asking = { what: "cancel" | "refund" | "report" | "release"; booking: Booking };
type DialogProps = { booking: Booking; onClose: () => void; onDone: (severe?: boolean) => void };

const Which = ({ booking: b }: { booking: Booking }) => {
  const f = useFormat();
  return (
    <p>
      <strong>{b.therapist_name}</strong>
      <br />
      {f.when(b.starts_at)}
    </p>
  );
};

function CancelDialog({ booking: b, onClose, onDone }: DialogProps) {
  const f = useFormat();
  const s = useT().sessions;
  const { busy, error, run } = useAction();
  const late = b.can_cancel_late;
  const cancel = () =>
    void run(async () => {
      await api(`/bookings/${b.id}/cancel`, { method: "POST", json: { without_refund: late } });
      toast(late ? s.cancelledLate : s.cancelled);
      onDone();
    });
  return (
    <Dialog
      title={s.cancelTitle}
      onClose={onClose}
      actions={
        <>
          <Button variant="danger" busy={busy} onClick={cancel}>
            {late ? s.cancelLate : s.cancelYes}
          </Button>
          <Button onClick={onClose}>{s.keep}</Button>
        </>
      }
    >
      <Which booking={b} />
      <p>{late ? s.cancelLateBody : (b.refund_as_reported ? s.cancelReported : s.cancelBody)(f.egp(b.price_piasters))}</p>
      <ErrorNotice error={error} />
    </Dialog>
  );
}

const SendOrNot = ({ busy, onClose }: { busy: boolean; onClose: () => void }) => {
  const t = useT();
  return (
    <>
      <Button type="submit" variant="primary" busy={busy}>
        {t.sessions.send}
      </Button>
      <Button onClick={onClose}>{t.common.cancel}</Button>
    </>
  );
};

/** Ticked, it reaches a person at once instead of waiting its turn. */
function Severe({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const s = useT().sessions;
  return <Check label={s.severe} hint={s.severeHint} checked={on} onChange={(e) => onChange(e.target.checked)} />;
}

function RefundDialog({ booking: b, onClose, onDone }: DialogProps) {
  const t = useT();
  const s = t.sessions;
  const { busy, error, run } = useAction();
  const [reason, setReason] = useState<DisputeReason | "">("");
  const [severe, setSevere] = useState(false);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const conduct = reason === "conduct";
  const send = (form: HTMLFormElement) => {
    setTried(true);
    if (!reason) return focusInvalid(form);
    void run(async () => {
      await api(`/bookings/${b.id}/dispute`, {
        method: "POST",
        json: { reason_code: reason, note: note.trim(), severe: conduct && severe },
      });
      if (!(conduct && severe)) toast(s.refundSent);
      onDone(conduct && severe);
    });
  };
  return (
    <Dialog title={s.refundTitle} onClose={onClose} onSubmit={send} actions={<SendOrNot busy={busy} onClose={onClose} />}>
      <Which booking={b} />
      <p>
        {s.refundBody} {s.refundSees}
      </p>
      <RadioGroup<DisputeReason | "">
        legend={s.reason}
        layout="stack"
        value={reason}
        onChange={setReason}
        options={DISPUTE_REASONS.map((r) => ({ value: r, label: t.disputeReasons[r] }))}
        error={tried && !reason ? s.reasonBad : null}
      />
      {conduct && <Severe on={severe} onChange={setSevere} />}
      <TextArea label={s.details} optional value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} dir="auto" />
      <ErrorNotice error={error} />
    </Dialog>
  );
}

function ReportDialog({ booking: b, onClose, onDone }: DialogProps) {
  const s = useT().sessions;
  const { busy, error, run } = useAction();
  const [severe, setSevere] = useState(false);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const short = note.trim().length < 3;
  const send = (form: HTMLFormElement) => {
    setTried(true);
    if (short) return focusInvalid(form);
    void run(async () => {
      await api(`/bookings/${b.id}/safety-report`, { method: "POST", json: { note: note.trim(), severe } });
      if (!severe) toast(canAskToCancel(b) ? s.reportSentCancel : s.reportSent);
      onDone(severe);
    });
  };
  return (
    <Dialog title={s.reportTitle} onClose={onClose} onSubmit={send} actions={<SendOrNot busy={busy} onClose={onClose} />}>
      <Which booking={b} />
      <p>{s.reportBody}</p>
      <TextArea
        label={s.details}
        hint={s.reportWrite}
        error={tried && short ? s.reportBad : null}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={1000}
        rows={5}
        dir="auto"
      />
      <Severe on={severe} onChange={setSevere} />
      <p className="small soft">{s.reportReply}</p>
      <ErrorNotice error={error} />
    </Dialog>
  );
}

/** After a report of a threat: it stays until the page is left, because a line that fades is no use to someone afraid. */
function SevereSent() {
  const t = useT();
  const s = t.sessions;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <Notice tone="warn">
      <h2 ref={heading} tabIndex={-1} className="no-ring">
        {s.severeTitle}
      </h2>
      <p>{s.severeBody}</p>
      <div>
        <CallLine first label={t.crisis.police} number={NUMBERS.police} />
        <CallLine label={t.crisis.women} note={t.crisis.womenNote} number={NUMBERS.women} />
        <CallLine label={t.crisis.hotline} number={NUMBERS.hotline} />
      </div>
    </Notice>
  );
}
const DIALOGS = { cancel: CancelDialog, refund: RefundDialog, report: ReportDialog, release: ReleaseDialog };

/** After the payment page: the address says nothing we trust. We wait for the server to say the booking is paid. */
function PaymentNotice({ booking: b, failed, since }: { booking: Booking; failed: boolean; since: number }) {
  const t = useT();
  const s = t.sessions;
  if (b.status === "PAID_ESCROW" || b.status === "IN_PROGRESS")
    return (
      <Notice tone="ok">
        <strong>{s.confirmed}</strong>
      </Notice>
    );
  if (b.status !== "LOCKED") return null;
  if (failed)
    return (
      <Notice tone="danger">
        <p>{s.failed}</p>
        <div>
          <Link className="btn btn-secondary btn-small" to={`/checkout/${b.id}`}>
            {t.common.retry}
          </Link>
        </div>
      </Notice>
    );
  return (
    <Notice tone="warn">
      <strong>{s.confirming}</strong>
      <p>{Date.now() - since > 25_000 ? s.slow : s.confirmingBody}</p>
    </Notice>
  );
}

/** Follows the booking someone has just paid for. The marker and the query work once: reloading or sharing the address
 *  must not show "paid" again. */
function usePaying() {
  const [params, setParams] = useSearchParams();
  const [paying, setPaying] = useState(() => {
    const id = sessionStorage.getItem(PAYING);
    const back = params.has("paid") || params.has("success");
    const failed = params.get("paid") === "0" || params.get("success") === "false";
    return id && back ? { id, failed, since: Date.now() } : null;
  });
  useEffect(() => {
    sessionStorage.removeItem(PAYING);
    if (params.size) setParams({}, { replace: true });
  }, [params, setParams]);
  return [paying, () => setPaying(null)] as const;
}

type Words = Dict["sessions"];
const reportLabel = (b: Booking, s: Words) => (b.reported_at && !b.report_closed_at ? s.reportMore : s.report);
/** What became of a report, so that nobody has to wonder whether it arrived. */
const reportState = (b: Booking, s: Words, when: (iso: string) => string) =>
  b.report_closed_at ? s.reportClosed(when(b.report_closed_at)) : b.reported_at && s.reported(when(b.reported_at));

function addToCalendar(b: Booking): void {
  downloadCalendar(useLang.getState().lang === "ar" ? "موعد" : "Appointment", b.id, b.starts_at, b.ends_at);
  toast(currentDict().sessions.calendarSaved);
}

type NextProps = { booking: Booking; ask: (what: Asking["what"]) => void; onChange: () => void };
function NextSession({ booking: b, ask, onChange }: NextProps) {
  const s = useT().sessions;
  const f = useFormat();
  return (
    <section className="next on-olive" aria-labelledby="next">
      <div>
        <h2 id="next">{b.can_join ? s.now : s.next}</h2>
        <div id="next-what">
          <p className="next-when">{f.when(b.starts_at)}</p>
          <p>{b.therapist_name}</p>
        </div>
        {!b.can_join && <p className="soft">{s.opens}</p>}
      </div>
      <div className="next-do">
        <div className="row">
          {b.can_join && (
            <Link className="btn btn-primary" to={`/session/${b.id}`} aria-describedby="next-what">
              {s.join}
            </Link>
          )}
          <Button
            variant={b.can_join ? "text" : "secondary"}
            aria-describedby={b.can_join ? "next-what" : "next-what next-calendar"}
            onClick={() => addToCalendar(b)}
          >
            {s.calendar}
          </Button>
        </div>
        {!b.can_join && (
          <p className="small" id="next-calendar">
            {s.calendarNote}
          </p>
        )}
        <div className="row">
          {canAskToCancel(b) && (
            <Button variant="text" aria-describedby="next-what" onClick={() => ask("cancel")}>
              {s.cancel}
            </Button>
          )}
          {b.can_report && (
            <Button variant="text" aria-describedby="next-what" onClick={() => ask("report")}>
              {reportLabel(b, s)}
            </Button>
          )}
        </div>
        {b.can_cancel && !b.refund_as_reported && (
          <p className="small">{s.freeUntil(f.whenIn(new Date(Date.parse(b.starts_at) - 86_400_000).toISOString()))}</p>
        )}
        {b.can_cancel_late && <p className="small">{s.lateNote}</p>}
        {b.refund_as_reported && <p className="small">{s.reportedRefund}</p>}
        {b.reported_at && <p className="small">{reportState(b, s, f.whenIn)}</p>}
        <Takeaway booking={b} onGone={onChange} />
      </div>
    </section>
  );
}

type ActionProps = {
  booking: Booking;
  /** Paid a moment ago, and the confirmation is still on its way. */
  confirming: boolean;
  ask: (what: Asking["what"]) => void;
};
function Actions({ booking: b, confirming, ask }: ActionProps) {
  const s = useT().sessions;
  const about = `s-${b.id}`; // tells the same buttons on different rows apart
  const report = b.can_report && (
    <Button small variant="text" aria-describedby={about} onClick={() => ask("report")}>
      {reportLabel(b, s)}
    </Button>
  );
  if (confirming) return null;
  if (isHeld(b))
    return (
      <>
        <Link className="btn btn-primary btn-small" to={`/checkout/${b.id}`} aria-describedby={about}>
          {s.pay}
        </Link>
        <Button small variant="text" aria-describedby={about} onClick={() => ask("release")}>
          {s.release}
        </Button>
      </>
    );
  if (isLive(b))
    return (
      <>
        {b.can_join && (
          <Link className="btn btn-primary btn-small" to={`/session/${b.id}`} aria-describedby={about}>
            {s.join}
          </Link>
        )}
        <Button small variant="text" aria-describedby={about} onClick={() => addToCalendar(b)}>
          {s.calendar}
        </Button>
        {canAskToCancel(b) && (
          <Button small variant="text" aria-describedby={about} onClick={() => ask("cancel")}>
            {s.cancel}
          </Button>
        )}
        {report}
      </>
    );
  return (
    <>
      {b.cancelled_by === "platform" || b.cancelled_by === "therapist" || b.reported_at || b.status === "NO_SHOW_DOCTOR" ? (
        <Link className="btn btn-text btn-small" to="/match" aria-describedby={about}>
          {s.findOther}
        </Link>
      ) : (
        <Link className="btn btn-text btn-small" to={`/therapists/${b.therapist_id}`} aria-describedby={about}>
          {s.bookAgain}
        </Link>
      )}
      {b.can_dispute && (
        <Button small variant="text" aria-describedby={about} onClick={() => ask("refund")}>
          {s.refund}
        </Button>
      )}
      {report}
    </>
  );
}

function SessionRow({ booking: b, onChange, ...actions }: ActionProps & { onChange: () => void }) {
  const t = useT();
  const f = useFormat();
  const s = t.sessions;
  const status = b.status === "LOCKED" && !isHeld(b) ? "EXPIRED" : b.status;
  const refunding = b.refund_requested && b.status !== "REFUNDED";
  const notes = [
    b.cancelled_by && s.cancelledBy[b.cancelled_by],
    b.status === "NO_SHOW_DOCTOR" && s.noShowDoctor,
    refunding && s.refundTime(f.egp(b.price_piasters)),
    b.cancelled_by && b.status === "REFUNDED" && s.refundedNote(f.egp(b.price_piasters)),
    b.cancelled_by === "patient" && b.status === "NO_SHOW_PATIENT" && s.lateCancelNote,
    b.status === "NO_SHOW_PATIENT" && !b.cancelled_by && s.missedNote,
    b.short_session && b.dispute_status === "OPEN" ? s.shortSession : b.dispute_status && s.refundStatus(t.disputeStatus[b.dispute_status]),
    b.refund_as_reported && s.reportedRefund,
    reportState(b, s, f.whenIn),
  ].filter(Boolean);
  return (
    <li className="s-row">
      <Monogram name={b.therapist_name} seed={b.therapist_id} />
      <div className="s-what">
        <div id={`s-${b.id}`}>
          <p>
            <strong>{b.therapist_name}</strong>
          </p>
          <p>{f.when(b.starts_at)}</p>
        </div>
        {notes.length > 0 && <p className="small soft">{notes.join(" ")}</p>}
        {(b.cancelled_by === "platform" || b.cancelled_by === "therapist" || b.status === "NO_SHOW_DOCTOR") && (
          <p className="small">
            {b.cancelled_by === "platform" && s.platformNext} {s.doneHarder} <Hotline />
          </p>
        )}
        {refunding && (
          <details className="fold small">
            <summary>{s.refundLate}</summary>
            <Contact />
          </details>
        )}
        <Takeaway booking={b} onGone={onChange} />
      </div>
      <Status tone={refunding ? undefined : TONE[status]}>
        {actions.confirming
          ? s.confirming
          : refunding
            ? s.refunding
            : b.cancelled_by === "patient" && b.status !== "REFUNDED"
              ? s.cancelledShort
              : t.bookingStatus[status]}
      </Status>
      <div className="row s-actions">
        <Actions booking={b} {...actions} />
      </div>
    </li>
  );
}

const Hotline = () => (
  <a className="ltr" href={`tel:${NUMBERS.hotline}`}>
    {NUMBERS.hotline}
  </a>
);

const byStart = (a: Booking, b: Booking) => Date.parse(a.starts_at) - Date.parse(b.starts_at);
function sortOut(all: Booking[]) {
  const live = all.filter(isLive).sort(byStart);
  const rest = all.filter((b) => !isLive(b));
  const ended = rest.filter((b) => b.status === "EXPIRED" || b.status === "LOCKED");
  // The large panel is for a session that will happen; unpaid holds stay in the list below it.
  const next = live.find((b) => b.status !== "LOCKED");
  return { next, upcoming: live.filter((b) => b !== next), past: rest.filter((b) => !ended.includes(b)), ended };
}

/** A quiet line for whoever made an account without keeping the words. Forgetting the password would cost them everything. */
function WordsMissing() {
  const a = useT().account;
  const { data } = useLoad(() => api<Account>("/account"), []);
  if (!data?.words_missing) return null;
  return (
    <p className="small">
      {a.wordsMissing} <Link to="/account#new-words">{a.wordsMissingDo}</Link>
    </p>
  );
}

export default function Sessions() {
  const t = useT();
  const f = useFormat();
  const s = t.sessions;
  useTitle(s.pageTitle);
  const { data, error, reload } = useLoad(() => api<Booking[]>("/bookings"), []);
  const [paying, stopFollowing] = usePaying();
  const nav = useNavigate();
  const came = useLocation().state as { left?: string; report?: string } | null;
  const [justLeft] = useState(came?.left); // the session they have just come out of
  const paid = data?.find((b) => b.id === paying?.id);
  const waiting = !!paying && !paying.failed && paid?.status === "LOCKED";
  const soon = data?.some((b) => isLive(b) && Date.parse(b.starts_at) - serverNow() < 30 * 60_000) ?? false;
  usePoll(reload, waiting ? 2500 : soon ? 15_000 : 60_000);

  const [asking, setAsking] = useState<Asking | null>(null);
  const [severe, setSevere] = useState(false);
  const alias = useAuth((x) => x.track === "ANONYMOUS");
  const [showEnded, setShowEnded] = useState(false);
  const [changes, setChanges] = useState(0); // the row someone acted on may be gone, so focus goes to the list's title
  const heading = useFocusOn(changes);
  // They pressed "leave and report" in the room. Once, so that a reload doesn't ask again.
  const toReport = data?.find((b) => b.id === came?.report && b.can_report);
  useEffect(() => {
    if (!toReport) return;
    setAsking({ what: "report", booking: toReport });
    nav("/bookings", { replace: true });
  }, [toReport, nav]);
  const done = (threatened = false) => {
    setAsking(null);
    if (threatened) setSevere(true);
    stopFollowing();
    void reload().then(() => threatened || setChanges((n) => n + 1));
  };
  const { next, upcoming, past, ended } = useMemo(() => sortOut(data ?? []), [data]);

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
  const list = (rows: Booking[]) => (
    <ul className="s-list">
      {rows.map((b) => (
        <SessionRow
          key={b.id}
          booking={b}
          confirming={waiting && b.id === paid?.id}
          ask={(what) => setAsking({ what, booking: b })}
          onChange={done}
        />
      ))}
    </ul>
  );
  const Asked = asking && DIALOGS[asking.what];
  const over = justLeft ? data.find((b) => b.id === justLeft) : undefined;
  const early = !!over?.can_join && Date.parse(over.ends_at) - serverNow() > 5 * 60_000;
  return (
    <Page>
      <div className="page-head">
        <h1 ref={heading} tabIndex={-1} className="no-ring">
          {s.title}
        </h1>
      </div>
      <div className="stack stack-wide">
        {severe && <SevereSent />}
        <TeamMessages />
        {paid && paying && (
          <div aria-live="polite">
            <PaymentNotice booking={paid} failed={paying.failed} since={paying.since} />
          </div>
        )}
        {over && (
          <Notice>
            <h2>{early ? s.leftTitle : s.doneTitle}</h2>
            <p>{over.reported_at ? s.doneReported : early ? s.leftBody(f.time(over.closes_at)) : s.doneBody}</p>
            <p>
              {s.doneHarder} <Hotline />
            </p>
            <div className="row">
              {early && (
                <Link className="btn btn-secondary btn-small" to={`/session/${over.id}`}>
                  {s.rejoin}
                </Link>
              )}
              {!early && !over.reported_at && (
                <Link className="btn btn-secondary btn-small" to={`/therapists/${over.therapist_id}`}>
                  {s.bookAgain}
                </Link>
              )}
              <Link className="btn btn-text btn-small" to="/therapists">
                {t.match.all}
              </Link>
            </div>
          </Notice>
        )}
        {alias && data.length > 0 && <WordsMissing />}
        {data.length === 0 && (
          <Empty title={s.emptyTitle}>
            <p>{s.emptyBody}</p>
            <Link className="btn btn-primary" to="/match">
              {t.nav.match}
            </Link>
          </Empty>
        )}
        {next && <NextSession booking={next} ask={(what) => setAsking({ what, booking: next })} onChange={done} />}
        {upcoming.length > 0 && (
          <section>
            <h2>{s.upcoming}</h2>
            {list(upcoming)}
          </section>
        )}
        {past.length > 0 && (
          <section>
            <h2>{s.past}</h2>
            {list(past)}
          </section>
        )}
        {ended.length > 0 && (
          <section>
            <Button variant="text" small aria-expanded={showEnded} onClick={() => setShowEnded(!showEnded)}>
              {showEnded ? s.hideEnded : s.showEnded(ended.length)}
            </Button>
            {showEnded && list(ended)}
          </section>
        )}
      </div>
      {Asked && <Asked booking={asking.booking} onClose={() => setAsking(null)} onDone={done} />}
    </Page>
  );
}
