const stamp = (iso: string): string => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");

/** A calendar entry that gives nothing away on a shared or work calendar: a neutral title, no names, no link. */
export function calendarFile(title: string, id: string, startsAt: string, endsAt: string, now = new Date().toISOString()): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Calendar//EN",
    "BEGIN:VEVENT",
    `UID:${id}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(startsAt)}`,
    `DTEND:${stamp(endsAt)}`,
    `SUMMARY:${title}`,
    "CLASS:PRIVATE",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${title}`,
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export function downloadCalendar(title: string, id: string, startsAt: string, endsAt: string): void {
  const url = URL.createObjectURL(new Blob([calendarFile(title, id, startsAt, endsAt)], { type: "text/calendar" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "appointment.ics" });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
