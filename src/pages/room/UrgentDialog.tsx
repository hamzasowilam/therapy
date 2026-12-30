import { useEffect, useRef, useState } from "react";
import { CallLine } from "../../components/Crisis";
import { Dialog, Notice } from "../../components/feedback";
import { Button, Check, RadioGroup, TextArea } from "../../components/form";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { NUMBERS } from "../../lib/numbers";
import { useFormat } from "../../lib/format";
import { serverNow } from "../../lib/clock";
import { useAction } from "../../lib/hooks";
import type { Concern, Danger } from "../../lib/types";

const DANGERS: Danger[] = ["self", "from_other", "to_other", "child"];
const EXTRA_MS = 30 * 60_000; // what the server adds after the planned end, or from now if that has passed

type Props = {
  session: { id: string; ends_at: string; closes_at: string };
  phone?: string;
  /** Whether the room is open now, so that it can be kept open. */
  inRoom?: boolean;
  /** The team already knows about this session. */
  told?: boolean;
  onTold: (c: Concern) => void;
  onClose: () => void;
};

/** For the therapist, when a client may be in danger. The numbers and the steps are there as soon as it opens, whatever
 *  happens to the connection. Telling the team comes after. */
export function UrgentDialog({ session, phone, inRoom, told, onTold, onClose }: Props) {
  const t = useT();
  const f = useFormat();
  const r = t.room;
  const { busy, error, run } = useAction();
  const [answer, setAnswer] = useState<Concern | null>(null);
  const [note, setNote] = useState("");
  const [danger, setDanger] = useState<Danger | "">("");
  const [show, setShow] = useState(false); // the danger may be a person beside them, so this is never on by itself
  const [shown, setShown] = useState(false);
  const [again, setAgain] = useState(false); // sent a second time from this window
  const known = told || !!answer;
  const news = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (answer) news.current?.closest("dialog")?.scrollTo(0, 0); // it is above what was just filled in
  }, [answer]);
  const until = Math.max(Date.parse(session.closes_at), Math.max(Date.parse(session.ends_at), serverNow()) + EXTRA_MS);
  const tell = () =>
    void run(async () => {
      const json = { note: note.trim(), show_numbers: show, ...(danger && { danger }) };
      const c = await api<Concern>(`/sessions/${session.id}/urgent-concern`, { method: "POST", json });
      setShown(shown || show);
      setShow(false);
      setAgain(known);
      setAnswer(c);
      setNote("");
      setDanger("");
      onTold(c);
    });
  return (
    <Dialog
      title={r.urgent}
      aside
      onClose={onClose}
      actions={
        <>
          <Button variant="primary" busy={busy} disabled={known && !note.trim() && !show && !danger} onClick={tell}>
            {known && !show ? r.urgentAdd : r.urgentTell}
          </Button>
          <Button onClick={onClose}>{t.common.close}</Button>
        </>
      }
    >
      <div role="status" ref={news}>
        {known && (
          <Notice tone="ok">
            <p>{!again ? r.urgentTold : answer?.news ? r.urgentAdded : r.urgentNoNews}</p>
            {answer?.open_until && <p>{r.openUntil(f.time(answer.open_until))}</p>}
          </Notice>
        )}
      </div>
      <p>{r.urgentNow}</p>
      <div>
        <CallLine first label={t.crisis.emergency} number={NUMBERS.ambulance} />
        <CallLine label={t.crisis.hotline} number={NUMBERS.hotline} />
        {phone ? <CallLine label={r.onCall} number={phone} /> : <p className="call-none">{r.noOnCall}</p>}
      </div>
      <div>
        <h3>{t.crisis.danger}</h3>
        <CallLine label={t.crisis.police} number={NUMBERS.police} />
        <CallLine label={t.crisis.women} number={NUMBERS.women} />
      </div>
      <div className="stack">
        <h3>{r.urgentWhat}</h3>
        <ol className="plain-steps">
          {r.urgentSteps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <p className="small">{r.urgentMinor(NUMBERS.child)}</p>
      </div>
      <RadioGroup<Danger | "">
        legend={`${r.dangerLegend} (${t.common.optional})`}
        layout="half"
        value={danger}
        onChange={setDanger}
        options={DANGERS.map((d) => ({ value: d, label: r.dangers[d] }))}
      />
      <TextArea
        label={r.urgentNote}
        optional={!known}
        hint={r.urgentNoteHint}
        rows={3}
        maxLength={1000}
        dir="auto"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {inRoom && !shown && (
        <Check label={r.urgentShow} hint={r.urgentShowHint} checked={show} onChange={(e) => setShow(e.target.checked)} />
      )}
      {!known && inRoom && <p className="small soft">{r.urgentTellHint(f.time(new Date(until).toISOString()))}</p>}
      {error && <Notice tone="danger">{r.urgentFailed}</Notice>}
    </Dialog>
  );
}
