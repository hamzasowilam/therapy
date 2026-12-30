import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Empty, ErrorNotice, LoadError, Loading, Notice, Status, toast } from "../../components/feedback";
import { Button, Select } from "../../components/form";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useAction, useFocusOn, useLoad } from "../../lib/hooks";
import type { AdminDispute, Outcome, PaymentProblem, QueueName, Reply, SafetyReport } from "../../lib/types";
import { Decided, Facts, MessageButton, Messages, ReasonDialog, useWaiting } from "./shared";

export type QueueProps = { decided: boolean; onShow: (decided: boolean) => void; onChange: () => void };
type Reload = () => void;

/** One queue: what waits, oldest first, or what was decided, newest first. */
function Queue<T extends { id: string }>({
  path,
  title,
  decided,
  onShow,
  onChange,
  item,
}: QueueProps & {
  path: string;
  title: string;
  item: (x: T, changed: Reload, refresh: Reload) => ReactNode;
}) {
  const a = useT().admin;
  const { data, error, reload } = useLoad(() => api<T[]>(`${path}?decided=${decided}`), [path, decided]);
  const [changes, setChanges] = useState(0);
  const heading = useFocusOn(changes);
  const changed = () => {
    onChange();
    void reload().then(() => setChanges((n) => n + 1));
  };
  return (
    <>
      <h2 ref={heading} tabIndex={-1} className="no-ring">
        {title}
      </h2>
      <div className="admin-filter">
        <Select label={a.show} value={String(decided)} onChange={(e) => onShow(e.target.value === "true")}>
          <option value="false">{a.open}</option>
          <option value="true">{a.decided}</option>
        </Select>
      </div>
      {error ? (
        <LoadError error={error} retry={reload} />
      ) : !data ? (
        <Loading />
      ) : !data.length ? (
        <Empty title={decided ? a.noneDecided : a.none} />
      ) : (
        <ul>
          {data.map((x) => (
            <li key={x.id} className="case">
              {item(x, changed, () => void reload())}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const Quote = ({ note }: { note: string }) => {
  const a = useT().admin;
  return note ? <blockquote dir="auto">{note}</blockquote> : <p className="soft">{a.noNote}</p>;
};

type CaseProps = { changed: Reload; refresh: Reload };

/** Who was in the room, and when: the one thing about a session that nobody has to be believed about. */
type Attendance = Pick<AdminDispute, "session_at" | "booking_status" | "client_joined" | "therapist_joined" | "together_s">;
function useAttendance() {
  const t = useT();
  const a = t.admin;
  const f = useFormat();
  return (d: Attendance): [string, ReactNode][] => [
    [a.session, f.when(d.session_at)],
    [a.status, t.staffBookingStatus[d.booking_status]],
    [a.joinedClient, d.client_joined ? f.time(d.client_joined) : a.never],
    [a.joinedTherapist, d.therapist_joined ? f.time(d.therapist_joined) : a.never],
    ...(d.together_s === null ? [] : [[a.together, t.common.minutes(Math.round(d.together_s / 60))] as [string, ReactNode]]),
  ];
}

/** Two people on the team should not decide about the same hour without knowing of each other. */
const Other = ({ to, children }: { to: QueueName; children: ReactNode }) => (
  <p>
    <Link to={`/admin?tab=${to}`}>{children}</Link>
  </p>
);

function Refund({ d, changed, refresh }: { d: AdminDispute } & CaseProps) {
  const t = useT();
  const a = t.admin;
  const f = useFormat();
  const waiting = useWaiting();
  const attendance = useAttendance();
  const [ask, setAsk] = useState<"refund" | "refuse" | null>(null);
  const decide = (path: string, done: string) => async (reason: string) => {
    await api(`/admin/disputes/${d.id}/${path}`, { method: "POST", json: { reason } });
    toast(done);
    setAsk(null);
    changed();
  };
  return (
    <>
      <div>
        <h3>{t.disputeReasons[d.reason_code]}</h3>
        {!d.resolved_at && <p className="soft">{waiting(d.created_at)}</p>}
        <Quote note={d.note} />
        {d.other_open && !d.resolved_at && <Other to="safety">{a.otherReport}</Other>}
        {d.resolved_at ? (
          <>
            <p>
              <Status>{t.disputeStatus[d.status]}</Status>
            </p>
            <Decided by={d} />
          </>
        ) : (
          <div className="row">
            <Button variant="primary" onClick={() => setAsk("refund")}>
              {a.refund}
            </Button>
            <Button onClick={() => setAsk("refuse")}>{a.noRefund}</Button>
          </div>
        )}
        <div className="row">
          <MessageButton booking={d.booking_id} to="client" who={d.client_alias} onSent={refresh} />
          <MessageButton
            booking={d.booking_id}
            to="therapist"
            who={d.therapist_name}
            secret={d.reason_code === "conduct"}
            onSent={refresh}
          />
        </div>
        <Messages list={d.messages} client={d.client_alias} therapist={d.therapist_name} />
      </div>
      <Facts
        rows={[
          [a.client, <bdi>{d.client_alias}</bdi>],
          [
            a.therapist,
            <Link to={`/admin/therapists/${d.therapist_id}`}>
              <bdi>{d.therapist_name}</bdi>
            </Link>,
          ],
          [a.amount, f.egp(d.amount_piasters)],
          ...attendance(d),
        ]}
      />
      {ask === "refund" && (
        <ReasonDialog
          title={a.refundTitle(d.client_alias)}
          yes={a.refund}
          onClose={() => setAsk(null)}
          onSend={decide("approve-refund", a.refundDone)}
        >
          <p>
            {a.refundBody(f.egp(d.amount_piasters), d.therapist_name)} {a.final}
          </p>
        </ReasonDialog>
      )}
      {ask === "refuse" && (
        <ReasonDialog
          title={a.noRefundTitle(d.client_alias)}
          yes={a.noRefund}
          onClose={() => setAsk(null)}
          onSend={decide("reject", a.noRefundDone)}
        >
          <p>
            {a.noRefundBody} {a.final}
          </p>
        </ReasonDialog>
      )}
    </>
  );
}

const OUTCOMES: Outcome[] = ["upheld", "not_upheld", "unclear"];
const ContactLink = ({ to }: { to: string }) => (
  <a className="ltr" href={to.includes("@") ? `mailto:${to}` : `tel:${to}`}>
    {to}
  </a>
);

function Safety({ r, changed, refresh }: { r: SafetyReport } & CaseProps) {
  const t = useT();
  const a = t.admin;
  const waiting = useWaiting();
  const attendance = useAttendance();
  const f = useFormat();
  const [closing, setClosing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const conduct = r.kind === "conduct";
  const about = r.kind === "conduct" ? r.therapist_name : r.client_alias;
  return (
    <>
      <div>
        <h3>{conduct ? a.conduct : a.urgent}</h3>
        {r.severe && (
          <p>
            <Status tone="danger">{a.severe}</Status>
          </p>
        )}
        {r.dangers.length > 0 && (
          <p>
            <strong>{f.list(r.dangers.map((d) => t.room.dangers[d]))}</strong>
          </p>
        )}
        {!r.resolved_at && <p className="soft">{waiting(r.created_at)}</p>}
        <Quote note={r.note} />
        {!r.resolved_at && r.severe && r.therapist_status === "VERIFIED" && <Notice tone="warn">{a.severeWhat}</Notice>}
        {!r.resolved_at && !conduct && <p>{a.urgentWhat}</p>}
        {r.client_stopped && <p>{a.under18Stopped}</p>}
        {r.refund === "OPEN" && !r.resolved_at && <Other to="refunds">{a.otherRefund}</Other>}
        {r.refund && r.refund !== "OPEN" && <p>{a.refundWas(t.disputeStatus[r.refund])}</p>}
        {r.resolved_at ? (
          <>
            {r.outcome && <p>{a.outcomes[r.outcome]}</p>}
            <Decided by={r} />
          </>
        ) : (
          <div className="row">
            <Button variant="primary" onClick={() => setClosing(true)}>
              {a.closeReport}
            </Button>
            {!conduct && !r.client_stopped && <Button onClick={() => setStopping(true)}>{a.under18}</Button>}
            <Link className="btn btn-secondary" to={`/admin/therapists/${r.therapist_id}`}>
              {a.view}
            </Link>
          </div>
        )}
        <div className="row">
          <MessageButton booking={r.booking_id} to="client" who={r.client_alias} onSent={refresh} />
          <MessageButton booking={r.booking_id} to="therapist" who={r.therapist_name} secret={r.kind === "conduct"} onSent={refresh} />
        </div>
        <Messages list={r.messages} client={r.client_alias} therapist={r.therapist_name} />
      </div>
      <Facts
        rows={[
          [a.client, <bdi>{r.client_alias}</bdi>],
          [
            a.therapist,
            <>
              <bdi>{r.therapist_name}</bdi> ({t.verification[r.therapist_status]})
            </>,
          ],
          ...(r.therapist_contact ? [[a.contact, <ContactLink to={r.therapist_contact} />] as [string, ReactNode]] : []),
          ...attendance(r),
        ]}
      />
      {stopping && (
        <ReasonDialog
          title={a.under18Title(r.client_alias)}
          yes={a.under18Yes}
          onClose={() => setStopping(false)}
          onSend={async (reason) => {
            const done = await api<{ sessions_refunded: number }>(`/admin/safety/${r.id}/under-age`, { method: "POST", json: { reason } });
            toast(a.under18Done(a.sessions(done.sessions_refunded)));
            setStopping(false);
            changed();
          }}
        >
          <p>{a.under18Body}</p>
        </ReasonDialog>
      )}
      {closing && (
        <ReasonDialog
          title={a.closeTitle(about)}
          yes={a.closeReport}
          label={a.didLabel}
          choice={
            conduct
              ? { legend: a.outcome, missing: a.outcomeBad, options: OUTCOMES.map((o) => ({ value: o, label: a.outcomes[o] })) }
              : undefined
          }
          onClose={() => setClosing(false)}
          onSend={async (reason, outcome) => {
            await api(`/admin/safety/${r.id}/close`, { method: "POST", json: { reason, ...(conduct && { outcome }) } });
            toast(a.closeDone);
            setClosing(false);
            changed();
          }}
        >
          <p>
            {conduct ? a.closeSeen : a.closeBody} {a.final}
          </p>
        </ReasonDialog>
      )}
    </>
  );
}

/** An answer to something the team wrote. It waits here until somebody says that it has been dealt with. */
function ReplyCase({ m, changed, refresh }: { m: Reply } & CaseProps) {
  const a = useT().admin;
  const f = useFormat();
  const waiting = useWaiting();
  const { busy, error, run } = useAction();
  const who = m.from === "client" ? (m.client_alias ?? a.client) : m.therapist_name;
  const done = () =>
    void run(async () => {
      await api(`/admin/replies/${m.id}/done`, { method: "POST" });
      toast(a.replyDoneToast);
      changed();
    });
  return (
    <>
      <div>
        <h3>
          <bdi>{a.replyFrom(who)}</bdi>
        </h3>
        {m.urgent && (
          <p>
            <Status tone="danger">{a.replyUrgent}</Status>
          </p>
        )}
        {!m.resolved_at && <p className="soft">{waiting(m.created_at)}</p>}
        <Quote note={m.reply} />
        <p className="small soft">
          {a.weWrote}, {f.whenIn(m.sent_at)}
        </p>
        <p className="as-written" dir="auto">
          {m.text}
        </p>
        {m.urgent && !m.resolved_at && <Notice tone="warn">{a.replyUrgentWhat}</Notice>}
        {m.resolved_at ? (
          <p>
            <strong>{a.handledBy(m.resolved_by ?? "", f.whenIn(m.resolved_at))}</strong>
          </p>
        ) : (
          <div className="row">
            <Button variant="primary" busy={busy} onClick={done}>
              {a.replyDone}
            </Button>
          </div>
        )}
        <div className="row">
          <MessageButton booking={m.booking_id} to={m.from} who={who} onSent={refresh} />
        </div>
        <ErrorNotice error={error} />
      </div>
      <Facts
        rows={[
          ...(m.client_alias ? [[a.client, <bdi>{m.client_alias}</bdi>] as [string, ReactNode]] : []),
          [
            a.therapist,
            <Link to={`/admin/therapists/${m.therapist_id}`}>
              <bdi>{m.therapist_name}</bdi>
            </Link>,
          ],
        ]}
      />
    </>
  );
}

function Payment({ x, changed }: { x: PaymentProblem; changed: Reload }) {
  const a = useT().admin;
  const f = useFormat();
  const waiting = useWaiting();
  const [closing, setClosing] = useState(false);
  return (
    <>
      <div>
        <h3>{a.paymentKinds[x.kind] ?? x.kind}</h3>
        {x.resolved_at ? (
          <Decided by={x} />
        ) : (
          <>
            <p className="soft">{waiting(x.created_at)}</p>
            <div>
              <Button variant="primary" onClick={() => setClosing(true)}>
                {a.closeCase}
              </Button>
            </div>
          </>
        )}
      </div>
      <Facts
        rows={[
          ...(x.amount_piasters === null ? [] : [[a.amount, f.egp(x.amount_piasters)] as [string, ReactNode]]),
          ...(x.booking_id ? [[a.booking, <span className="ltr small">{x.booking_id}</span>] as [string, ReactNode]] : []),
        ]}
      />
      {closing && (
        <ReasonDialog
          title={a.paymentTitle}
          yes={a.closeCase}
          onClose={() => setClosing(false)}
          onSend={async (reason) => {
            await api(`/admin/payments/${x.id}/close`, { method: "POST", json: { reason } });
            toast(a.closeDone);
            setClosing(false);
            changed();
          }}
        >
          <p>{a.paymentBody}</p>
        </ReasonDialog>
      )}
    </>
  );
}

export const Refunds = (p: QueueProps) => (
  <Queue<AdminDispute>
    {...p}
    path="/admin/disputes"
    title={useT().admin.queues.refunds}
    item={(d, changed, refresh) => <Refund d={d} changed={changed} refresh={refresh} />}
  />
);
export const SafetyReports = (p: QueueProps) => (
  <Queue<SafetyReport>
    {...p}
    path="/admin/safety"
    title={useT().admin.queues.safety}
    item={(r, changed, refresh) => <Safety r={r} changed={changed} refresh={refresh} />}
  />
);
export const Replies = (p: QueueProps) => (
  <Queue<Reply>
    {...p}
    path="/admin/replies"
    title={useT().admin.queues.replies}
    item={(m, changed, refresh) => <ReplyCase m={m} changed={changed} refresh={refresh} />}
  />
);
export const Payments = (p: QueueProps) => (
  <Queue<PaymentProblem>
    {...p}
    path="/admin/payments"
    title={useT().admin.queues.payments}
    item={(x, changed) => <Payment x={x} changed={changed} />}
  />
);
