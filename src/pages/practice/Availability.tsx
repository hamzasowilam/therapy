import { useMemo, useState } from "react";
import { Dialog, ErrorNotice, LoadError, Loading, Notice, toast } from "../../components/feedback";
import { Button, CheckGroup, Select } from "../../components/form";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useAction, useLoad } from "../../lib/hooks";
import { groupByDay, isoDay, laterWeeks, overlaps, SESSION_MIN, startOf, timesOfDay, tooClose, weeklyOn } from "../../lib/schedule";
import type { OwnSlot } from "../../lib/types";

const WEEK = ["6", "0", "1", "2", "3", "4", "5"]; // the week starts on Saturday in Egypt
const REPEATS = [1, 2, 4, 8];

const AT_ONCE = 200; // the most the server takes in one request
/** In parts, one after another, so that a full week repeated for two months goes through. Returns how many were added. */
async function publish(starts: string[]): Promise<number> {
  let added = 0;
  for (let i = 0; i < starts.length; i += AT_ONCE) {
    const slots = starts.slice(i, i + AT_ONCE).map((starts_at) => ({ starts_at, minutes: SESSION_MIN }));
    added += (await api<{ added: OwnSlot[] }>("/therapist/me/slots/batch", { method: "POST", json: { slots } })).added.length;
  }
  return added;
}

const DAY_MS = 86_400_000;

function AddTimes({ slots, reload }: { slots: OwnSlot[]; reload: () => Promise<void> }) {
  const t = useT();
  const f = useFormat();
  const p = t.practice;
  const { busy, error, run } = useAction();
  const days = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => {
        const d = new Date();
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() + i);
        return d;
      }),
    [],
  );
  const [from, setFrom] = useState(isoDay(days[0]));
  const [weekdays, setWeekdays] = useState<string[]>([]);
  const [times, setTimes] = useState<string[]>([]);
  const [weeks, setWeeks] = useState(1);
  const starts = weeklyOn(from, weekdays.map(Number), times, weeks);
  const thisWeek = [weekdays.map(Number), times, 1] as const;
  const passed = weeklyOn(from, ...thisWeek, new Date(days[0].getTime() - DAY_MS)).length - weeklyOn(from, ...thisWeek).length;
  const taken = (s: Date) => slots.some((x) => overlaps(s, x));
  const free = starts.filter((s) => !taken(s));
  const skipped = starts.filter(taken).map((s) => f.when(s.toISOString()));
  const shown = skipped.length > 4 ? [...skipped.slice(0, 3), p.andMore(skipped.length - 3)] : skipped;
  const dayName = (n: string) => f.weekdayLong(new Date(2024, 0, 7 + Number(n))); // 7 January 2024 was a Sunday

  const go = () =>
    void run(async () => {
      const added = await publish(free.map((s) => s.toISOString()));
      setTimes([]);
      setWeekdays([]);
      toast(p.published(added));
      await reload();
    });
  return (
    <section className="panel stack">
      <h2>{p.addTitle}</h2>
      {slots.length > 0 && (
        <div className="to-calendar">
          <Button small onClick={() => document.getElementById("calendar")?.focus()}>
            {p.toCalendar(slots.length)}
          </Button>
        </div>
      )}
      <CheckGroup
        legend={p.weekdays}
        value={weekdays}
        onChange={setWeekdays}
        options={WEEK.map((d) => ({ value: d, label: dayName(d) }))}
      />
      <CheckGroup
        legend={p.times}
        hint={p.timesHint}
        value={times}
        onChange={setTimes}
        options={timesOfDay().map((x) => ({
          value: x,
          label: f.time(startOf(from, x).toISOString()),
          disabled: !times.includes(x) && times.some((y) => tooClose(x, y)),
        }))}
      />
      <div className="two">
        <Select label={p.from} value={from} onChange={(e) => setFrom(e.target.value)}>
          {days.map((d) => (
            <option key={isoDay(d)} value={isoDay(d)}>
              {f.day(d)}
            </option>
          ))}
        </Select>
        <Select label={p.repeat} value={weeks} onChange={(e) => setWeeks(+e.target.value)}>
          {REPEATS.map((n) => (
            <option key={n} value={n}>
              {p.repeats(n)}
            </option>
          ))}
        </Select>
      </div>
      <p className="small soft">
        {p.otherHours} {f.zoneNote()}
      </p>
      <ErrorNotice error={error} />
      {passed > 0 && <Notice>{p.passedAhead(passed)}</Notice>}
      {skipped.length > 0 && <Notice tone="warn">{p.skipAhead(skipped.length, f.list(shown))}</Notice>}
      <Button variant="primary" disabled={!free.length} busy={busy} busyLabel={p.publishing} onClick={go}>
        {p.publish(free.length)}
      </Button>
    </section>
  );
}

function Calendar({ slots, reload }: { slots: OwnSlot[]; reload: () => Promise<void> }) {
  const f = useFormat();
  const p = useT().practice;
  const t = useT();
  const { error, run } = useAction();
  const [asking, setAsking] = useState<OwnSlot | null>(null); // the same hour is open in later weeks too
  const remove = (gone: OwnSlot[]) => {
    setAsking(null);
    void run(async () => {
      const { removed } = await api<{ removed: string[] }>("/therapist/me/slots/remove", {
        method: "POST",
        json: { ids: gone.map((s) => s.id) },
      });
      await reload();
      const putBack = gone.filter((s) => removed.includes(s.id)).map((s) => s.starts_at);
      const undo = () =>
        void run(async () => {
          toast(p.published(await publish(putBack)));
          await reload();
        });
      if (!putBack.length) return toast(p.removedNone);
      const at = new Date(putBack[0]);
      const said =
        putBack.length === 1
          ? p.removedOne(f.when(putBack[0]))
          : p.removedMany(`${f.weekdayLong(at)} ${f.time(putBack[0])}`, putBack.length);
      toast(said, { action: { label: t.common.undo, run: undo } });
    });
  };
  return (
    <section className="stack">
      <h2 id="calendar" tabIndex={-1} className="no-ring">
        {p.openTimes}
      </h2>
      <ErrorNotice error={error} />
      {!slots.length && <p>{p.noOpen}</p>}
      <div>
        {groupByDay(slots).map(([key, rows]) => (
          <div key={key} className="day">
            <h3>{f.day(rows[0].starts_at)}</h3>
            <ul className="slots">
              {rows.map((s) => (
                <li key={s.id} className={s.status === "OPEN" ? "" : "is-taken"}>
                  {f.time(s.starts_at)}
                  {s.status === "OPEN" ? (
                    <button
                      type="button"
                      aria-label={p.removeTime(f.when(s.starts_at))}
                      onClick={() => (laterWeeks(s, slots).length ? setAsking(s) : remove([s]))}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  ) : (
                    <strong>{p.slot[s.status]}</strong>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {asking && (
        <Dialog
          title={p.removeWhich(f.whenIn(asking.starts_at))}
          onClose={() => setAsking(null)}
          actions={
            <>
              <Button variant="primary" onClick={() => remove([asking])}>
                {p.removeOnly}
              </Button>
              <Button onClick={() => remove([asking, ...laterWeeks(asking, slots)])}>{p.removeLater}</Button>
            </>
          }
        >
          <p>{p.removeWhichBody}</p>
        </Dialog>
      )}
    </section>
  );
}

export function Availability() {
  const { data, error, reload } = useLoad(() => api<OwnSlot[]>("/therapist/me/slots"), []);
  if (error) return <LoadError error={error} retry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="availability">
      <AddTimes slots={data} reload={reload} />
      <Calendar slots={data} reload={reload} />
    </div>
  );
}
