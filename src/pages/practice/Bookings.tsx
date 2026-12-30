import { useState } from "react";
import { Link } from "react-router";
import { Dialog, Empty, ErrorNotice, LoadError, Loading, Status, toast } from "../../components/feedback";
import { Button, TextArea } from "../../components/form";
import { Monogram } from "../../components/Monogram";
import { useT, type Dict } from "../../i18n";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { serverNow } from "../../lib/clock";
import { useAction, useFocusOn, useLoad, usePoll } from "../../lib/hooks";
import { downloadCalendar } from "../../lib/ics";
import type { PracticeBooking } from "../../lib/types";
import { UrgentDialog } from "../room/UrgentDialog";
import { Promises } from "./Promises";

const isLive = (b: PracticeBooking) => ["PAID_ESCROW", "IN_PROGRESS"].includes(b.status) && !b.refund_requested;

function CancelDialog({ booking: b, onClose, onDone }: { booking: PracticeBooking; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const f = useFormat();
  const p = t.practice;
  const { busy, error, run } = useAction();
  const cancel = () =>
    void run(async () => {
      await api(`/therapist/me/bookings/${b.id}/cancel`, { method: "POST" });
      toast(p.cancelled);
      onDone();
    });
  return (
    <Dialog
      title={p.cancelTitle}
      onClose={onClose}
      actions={
        <>
          <Button variant="danger" busy={busy} onClick={cancel}>
            {p.cancelYes}
          </Button>
          <Button onClick={onClose}>{t.sessions.keep}</Button>
        </>
      }
    >
      <p>
        <strong>
          <bdi>{b.patient_alias}</bdi>
        </strong>
        <br />
        {f.when(b.starts_at)}
      </p>
      <p>{p.cancelBody}</p>
      <ErrorNotice error={error} />
    </Dialog>
  );
}

/** Something for the client to keep after the chat is gone. It is not a clinical record. */
function LeaveNote({ booking: b, onClose, onDone }: { booking: PracticeBooking; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const f = useFormat();
  const p = t.practice;
  const { busy, error, run } = useAction();
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const short = text.trim().length < 3;
  const send = () => {
    setTried(true);
    if (short) return;
    void run(async () => {
      await api(`/therapist/me/bookings/${b.id}/takeaway`, { method: "PUT", json: { text: text.trim() } });
      toast(p.noteLeft);
      onDone();
    });
  };
  return (
    <Dialog
      title={p.noteTitle}
      onClose={onClose}
      onSubmit={send}
      actions={
        <>
          <Button type="submit" variant="primary" busy={busy}>
            {p.noteSend}
          </Button>
          <Button onClick={onClose}>{t.common.cancel}</Button>
        </>
      }
    >
      <p>
        <strong>
          <bdi>{b.patient_alias}</bdi>
        </strong>
        <br />
        {f.when(b.starts_at)}
      </p>
      <p>{p.noteBody}</p>
      {b.note_left_at && <p>{p.noteReplaces}</p>}
      <TextArea
        label={p.noteLabel}
        hint={p.noteHint}
        value={text}
        onChange={(e) => setText(e.target.value)}
        error={tried && short ? t.errors.required : null}
        maxLength={2000}
        rows={5}
        dir="auto"
        required
      />
      <ErrorNotice error={error} />
    </Dialog>
  );
}

const note = (t: Dict, b: PracticeBooking) => downloadCalendar(t.dir === "rtl" ? "موعد" : "Appointment", b.id, b.starts_at, b.ends_at);

/** The session whose room is open. Nothing else on the page matters as much. */
function Now({ booking: b, onWorried }: { booking: PracticeBooking; onWorried: () => void }) {
  const t = useT();
  const f = useFormat();
  const p = t.practice;
  const waiting = serverNow() > Date.parse(b.starts_at) && serverNow() < Date.parse(b.wait_until);
  return (
    <section className="next on-olive" aria-labelledby="next">
      <div>
        <h2 id="next">{t.sessions.now}</h2>
        <div id="next-what">
          <p className="next-when">{f.when(b.starts_at)}</p>
          <p>
            <bdi>{b.patient_alias}</bdi>
          </p>
        </div>
        {waiting && <p className="small">{p.waitUntil(f.time(b.wait_until))}</p>}
        {b.concern_at && <p className="small">{p.concernOn(f.whenIn(b.concern_at))}</p>}
      </div>
      <div className="next-do">
        <div className="row">
          <Link className="btn btn-primary" to={`/session/${b.id}`} aria-describedby="next-what">
            {p.join}
          </Link>
          {b.can_raise_concern && (
            <Button variant="text" aria-describedby="next-what" onClick={onWorried}>
              {t.room.urgent}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

export function Bookings({ phone, onAdd }: { phone: string; onAdd: () => void }) {
  const t = useT();
  const f = useFormat();
  const p = t.practice;
  const { data, error, reload } = useLoad(() => api<PracticeBooking[]>("/therapist/me/bookings"), []);
  usePoll(reload, 30_000);
  const [worried, setWorried] = useState<PracticeBooking | null>(null);
  const [cancelling, setCancelling] = useState<PracticeBooking | null>(null);
  const [noting, setNoting] = useState<PracticeBooking | null>(null);
  const [changes, setChanges] = useState(0);
  const heading = useFocusOn(changes);
  if (error) return <LoadError error={error} retry={reload} />;
  if (!data) return <Loading />;
  if (!data.length)
    return (
      <Empty title={p.noSessions}>
        <p>{p.noSessionsBody}</p>
        <Button variant="primary" onClick={onAdd}>
          {p.addTimes}
        </Button>
      </Empty>
    );
  // Something the next session with the same person should start from.
  const earlier = (b: PracticeBooking) =>
    data.some((x) => x.concern_at && x.id !== b.id && x.patient_alias === b.patient_alias && x.starts_at < b.starts_at);
  const row = (b: PracticeBooking) => {
    const about = `s-${b.id}`; // tells the same buttons on different rows apart
    const refunding = b.refund_requested && b.status !== "REFUNDED";
    return (
      <li key={b.id} className="s-row">
        <Monogram name={b.patient_alias} />
        <div className="s-what">
          <div id={about}>
            <p>
              <strong>
                <bdi>{b.patient_alias}</bdi>
              </strong>
            </p>
            <p>{f.when(b.starts_at)}</p>
          </div>
          {b.cancelled_by && <p className="small soft">{p.cancelledBy[b.cancelled_by]}</p>}
          {b.note_left_at && <p className="small soft">{p.noteLeftAt(f.whenIn(b.note_left_at))}</p>}
          {b.concern_at && <p className="small">{p.concernOn(f.whenIn(b.concern_at))}</p>}
          {b.status === "COMPLETED" && !b.can_leave_note && !b.note_left_at && <p className="small soft">{p.noteClosed}</p>}
          {isLive(b) && !b.concern_at && earlier(b) && <p className="small">{p.earlierConcern}</p>}
        </div>
        <Status tone={isLive(b) ? "ok" : undefined}>{refunding ? p.refunding : t.staffBookingStatus[b.status]}</Status>
        <div className="row s-actions">
          {isLive(b) && (
            <Button
              small
              variant="text"
              aria-describedby={about}
              onClick={() => {
                note(t, b);
                toast(t.sessions.calendarSaved);
              }}
            >
              {t.sessions.calendar}
            </Button>
          )}
          {b.can_leave_note && (
            <Button small variant="text" aria-describedby={about} onClick={() => setNoting(b)}>
              {b.note_left_at ? p.noteReplace : p.noteLeave}
            </Button>
          )}
          {b.can_cancel && (
            <Button small variant="text" aria-describedby={about} onClick={() => setCancelling(b)}>
              {p.cancel}
            </Button>
          )}
          {b.can_raise_concern && (
            <Button small variant="text" aria-describedby={about} onClick={() => setWorried(b)}>
              {t.room.urgent}
            </Button>
          )}
        </div>
      </li>
    );
  };
  const now = data.find((b) => b.can_join);
  const upcoming = data.filter((b) => isLive(b) && b !== now).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const past = data.filter((b) => !isLive(b) && b !== now);
  return (
    <div className="stack stack-wide">
      {now && <Now booking={now} onWorried={() => setWorried(now)} />}
      <section className="stack">
        <h2 ref={heading} tabIndex={-1} className="no-ring">
          {p.upcoming}
        </h2>
        <p className="soft">{p.whatYouSee}</p>
        {upcoming.length ? <ul className="s-list">{upcoming.map(row)}</ul> : <p>{p.noSessionsBody}</p>}
      </section>
      {past.length > 0 && (
        <section>
          <h2>{p.past}</h2>
          <ul className="s-list">{past.map(row)}</ul>
        </section>
      )}
      <Promises />
      {worried && (
        <UrgentDialog
          session={worried}
          phone={phone}
          inRoom={worried.can_join}
          told={!!worried.concern_at}
          onTold={() => void reload()}
          onClose={() => setWorried(null)}
        />
      )}
      {noting && (
        <LeaveNote
          booking={noting}
          onClose={() => setNoting(null)}
          onDone={() => {
            setNoting(null);
            void reload();
          }}
        />
      )}
      {cancelling && (
        <CancelDialog
          booking={cancelling}
          onClose={() => setCancelling(null)}
          onDone={() => {
            setCancelling(null);
            void reload().then(() => setChanges((n) => n + 1));
          }}
        />
      )}
    </div>
  );
}
