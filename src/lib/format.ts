import { useMemo } from "react";
import { useT, type Dict } from "../i18n";

const DAY = 86_400_000;
export const dayKey = (d: Date | string): string => {
  const x = new Date(d);
  return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
};

export function formatters(t: Dict) {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(t.locale, o);
  const time = f({ hour: "numeric", minute: "2-digit", hour12: true });
  const long = f({ weekday: "long", day: "numeric", month: "long" });
  const short = f({ weekday: "short", day: "numeric", month: "short" });
  const weekday = f({ weekday: "short" });
  const dayMonth = f({ day: "numeric", month: "short" });
  const dayMonthYear = f({ day: "numeric", month: "long", year: "numeric" });
  const weekdayLong = f({ weekday: "long" });
  const month = f({ month: "short" });
  const number = new Intl.NumberFormat(t.locale, { maximumFractionDigits: 2 });
  // "am" and "pm" never stand on a line of their own
  const at = (iso: string) => time.format(new Date(iso)).replace(/\s/g, "\u00a0");
  const relativeDay = (iso: Date | string): string | null => {
    if (dayKey(iso) === dayKey(new Date())) return t.sessions.today;
    if (dayKey(iso) === dayKey(new Date(Date.now() + DAY))) return t.sessions.tomorrow;
    return null;
  };
  const moment = (iso: string, day: string | null) => `${day ?? short.format(new Date(iso))}${comma}${at(iso)}`;
  const comma = t.dir === "rtl" ? "، " : ", ";
  return {
    time: at,
    day: (iso: Date | string) => relativeDay(iso) ?? long.format(new Date(iso)),
    dayShort: (iso: Date | string) => relativeDay(iso) ?? short.format(new Date(iso)),
    weekday: (iso: Date | string) => weekday.format(new Date(iso)),
    weekdayLong: (iso: Date | string) => weekdayLong.format(new Date(iso)),
    month: (iso: Date | string) => month.format(new Date(iso)),
    dayMonthYear: (iso: string) => dayMonthYear.format(new Date(iso)),
    dayMonth: (iso: Date | string) => dayMonth.format(new Date(iso)),
    when: (iso: string) => moment(iso, relativeDay(iso)),
    /** The same, for the middle of a sentence. */
    whenIn: (iso: string) => moment(iso, relativeDay(iso)?.toLowerCase() ?? null),
    egp: (piasters: number) => (t.dir === "rtl" ? `${number.format(piasters / 100)} ج.م` : `EGP ${number.format(piasters / 100)}`),
    list: (items: string[]) => items.join(comma),
    zoneNote: () => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return tz === "Africa/Cairo" ? t.common.cairoTime : t.common.timezone(tz.replace(/^.*\//, "").replace(/_/g, " "));
    },
  };
}
export type Formatters = ReturnType<typeof formatters>;

export const useFormat = (): Formatters => {
  const t = useT();
  return useMemo(() => formatters(t), [t]);
};

/** 125 -> "2:05". Isolated left-to-right so it reads correctly inside Arabic text. */
export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  return `\u2066${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}\u2069`;
};
