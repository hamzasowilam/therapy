/** Start times a therapist can offer: on the half hour, in their own time zone. */
export const SESSION_MIN = 50;
const HOURS = { from: 8, to: 22 };
export const HORIZON_DAYS = 60;

export const startOf = (day: string, hhmm: string): Date => {
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = hhmm.split(":").map(Number);
  return new Date(y, m - 1, d, h, min);
};
export const isoDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const timesOfDay = (): string[] =>
  Array.from(
    { length: (HOURS.to - HOURS.from) * 2 },
    (_, i) => `${String(HOURS.from + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
  );

/** The same local time each week. Built from calendar days, so it survives a clock change. */
export function weekly(day: string, times: string[], weeks: number, now = new Date()): Date[] {
  const [y, m, d] = day.split("-").map(Number);
  const limit = now.getTime() + HORIZON_DAYS * 86_400_000;
  return Array.from({ length: weeks }, (_, w) => isoDay(new Date(y, m - 1, d + 7 * w)))
    .flatMap((x) => times.map((time) => startOf(x, time)))
    .filter((x) => x.getTime() >= now.getTime() + 3_660_000 && x.getTime() <= limit)
    .sort((a, b) => a.getTime() - b.getTime());
}
export const overlaps = (start: Date, other: { starts_at: string; ends_at: string }): boolean =>
  start.getTime() < Date.parse(other.ends_at) && start.getTime() + SESSION_MIN * 60_000 > Date.parse(other.starts_at);

export function groupByDay<S extends { starts_at: string }>(slots: S[]): [string, S[]][] {
  const days = new Map<string, S[]>();
  for (const s of slots) {
    const k = isoDay(new Date(s.starts_at));
    days.set(k, [...(days.get(k) ?? []), s]);
  }
  return [...days];
}

/** Several weekdays at once: each one starts on its first date from `from` on. 0 is Sunday. */
export function weeklyOn(from: string, weekdays: number[], times: string[], weeks: number, now = new Date()): Date[] {
  const [y, m, d] = from.split("-").map(Number);
  const first = new Date(y, m - 1, d).getDay();
  return weekdays
    .flatMap((day) => weekly(isoDay(new Date(y, m - 1, d + ((day - first + 7) % 7))), times, weeks, now))
    .sort((a, b) => a.getTime() - b.getTime());
}

/** Two start times on one day that would run into each other. */
export const tooClose = (a: string, b: string): boolean =>
  Math.abs(startOf("2024-01-07", a).getTime() - startOf("2024-01-07", b).getTime()) < SESSION_MIN * 60_000;

/** The same weekday and time in the weeks after, as long as nobody has booked it. */
export function laterWeeks<S extends { id: string; starts_at: string; status: string }>(slot: S, all: S[]): S[] {
  const at = new Date(slot.starts_at);
  return all.filter((x) => {
    const y = new Date(x.starts_at);
    return (
      x.status === "OPEN" && y > at && y.getDay() === at.getDay() && y.getHours() === at.getHours() && y.getMinutes() === at.getMinutes()
    );
  });
}

/** Many start times are easier to scan in parts. */
export const partOfDay = (iso: string): "morning" | "afternoon" | "evening" => {
  const h = new Date(iso).getHours();
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
};
