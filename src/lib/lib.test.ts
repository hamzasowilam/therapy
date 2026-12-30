import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ar } from "../i18n/ar";
import { en } from "../i18n/en";
import { ALIAS, randomAlias } from "./alias";
import { applyFilters, fold, NO_FILTERS } from "./directory";
import { errorText } from "./errors";
import { clock, formatters } from "./format";
import { calendarFile } from "./ics";
import { initials, tone } from "./initials";
import { cleanPhone, isEgyptianMobile, isEmail, toLatinDigits } from "./phone";
import { groupByDay, isoDay, laterWeeks, overlaps, partOfDay, tooClose, weekly, weeklyOn } from "./schedule";
import type { DirectoryEntry } from "./types";

describe("initials", () => {
  it("leaves titles out and works in both scripts", () => {
    const letters = (name: string) => initials(name).replace("\u200c", "");
    expect(letters("Dr. Nour Salem")).toBe("NS");
    expect(letters("quiet-river-1")).toBe("QR");
    expect(letters("د. نور سالم")).toBe("نس");
  });
  it("gives the same name the same tone", () => {
    expect(tone("abc")).toBe(tone("abc"));
  });
});

describe("alias", () => {
  it("suggests aliases the server accepts, in both languages", () => {
    for (let i = 0; i < 200; i++) for (const l of ["en", "ar"] as const) expect(randomAlias(l)).toMatch(ALIAS);
  });
  it("refuses spaces, short names and symbols", () => {
    for (const bad of ["ab", "a b c", "name!", "x".repeat(33)]) expect(bad).not.toMatch(ALIAS);
  });
});

describe("phone", () => {
  it("accepts the ways people write an Egyptian mobile", () => {
    for (const ok of ["010 1234 5678", "+20 101 234 5678", "٠١٠١٢٣٤٥٦٧٨", "0112-345-6789"]) expect(isEgyptianMobile(ok), ok).toBe(true);
  });
  it("refuses landlines, wrong lengths and other countries", () => {
    for (const bad of ["0223456789", "0101234567", "+44 7700 900123", ""]) expect(isEgyptianMobile(bad), bad).toBe(false);
  });
  it("cleans and converts digits", () => {
    expect(toLatinDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
    expect(cleanPhone("010 1234 5678")).not.toMatch(/\s/);
    expect(isEmail("a@b.co")).toBe(true);
    expect(isEmail("a@b")).toBe(false);
  });
});

describe("calendar file", () => {
  it("gives nothing away", () => {
    const f = calendarFile("Appointment", "b1", "2030-01-02T10:00:00Z", "2030-01-02T10:50:00Z", "2030-01-01T00:00:00Z");
    expect(f).toContain("DTSTART:20300102T100000Z");
    expect(f).toContain("SUMMARY:Appointment");
    expect(f).not.toMatch(/sakina|therap|http/i);
    expect(f.split("\r\n").length).toBeGreaterThan(10);
  });
});

describe("format", () => {
  const f = formatters(en);
  it("names today and tomorrow", () => {
    expect(f.day(new Date())).toBe("Today");
    expect(f.dayShort(new Date(Date.now() + 86_400_000))).toBe("Tomorrow");
  });
  it("shows money from piasters", () => {
    expect(f.egp(60_000)).toBe("EGP 600");
    expect(f.egp(51_050)).toBe("EGP 510.5");
    expect(formatters(ar).egp(60_000)).toContain("ج.م");
  });
  it("counts down", () => {
    expect(clock(125)).toContain("2:05");
    expect(clock(-3)).toContain("0:00");
  });
});

describe("schedule", () => {
  const now = new Date(2030, 0, 6, 12, 0);
  it("repeats at the same local time and drops what is past or too far ahead", () => {
    const list = weekly("2030-01-06", ["10:00", "18:00"], 3, now);
    expect(list.map((d) => d.getHours())).toEqual([18, 10, 18, 10, 18]);
    expect(weekly("2030-01-06", ["18:00"], 20, now).length).toBe(9);
  });
  it("finds overlaps but allows back to back", () => {
    const busy = { starts_at: new Date(2030, 0, 6, 10, 0).toISOString(), ends_at: new Date(2030, 0, 6, 10, 50).toISOString() };
    expect(overlaps(new Date(2030, 0, 6, 10, 30), busy)).toBe(true);
    expect(overlaps(new Date(2030, 0, 6, 10, 50), busy)).toBe(false);
    expect(overlaps(new Date(2030, 0, 6, 9, 30), busy)).toBe(true);
  });
  it("publishes several weekdays, each from its first date on", () => {
    const list = weeklyOn("2030-01-06", [2, 0], ["18:00"], 2, now); // the 6th is a Sunday
    expect(list.map((d) => d.getDate())).toEqual([6, 8, 13, 15]);
    expect(tooClose("10:00", "10:30")).toBe(true);
    expect(tooClose("10:00", "11:00")).toBe(false);
  });
  it("finds the same time in later weeks, but never a booked one", () => {
    const at = (day: number, status = "OPEN") => ({ id: String(day), starts_at: new Date(2030, 0, day, 18).toISOString(), status });
    const all = [at(6), at(7), at(13), at(20, "BOOKED"), at(27)];
    expect(laterWeeks(all[0], all).map((x) => x.id)).toEqual(["13", "27"]);
  });
  it("splits a day into parts", () => {
    expect([8, 12, 16, 17].map((h) => partOfDay(new Date(2030, 0, 1, h).toISOString()))).toEqual([
      "morning",
      "afternoon",
      "afternoon",
      "evening",
    ]);
  });
  it("groups by local day", () => {
    expect(groupByDay([{ starts_at: now.toISOString() }])[0][0]).toBe(isoDay(now));
  });
});

describe("directory filters", () => {
  const t = (id: string, x: Partial<DirectoryEntry>): DirectoryEntry => ({
    id,
    display_name: id,
    bio: "",
    specialties: ["anxiety"],
    languages: ["ar"],
    gender: "female",
    profession: "psychologist",
    years_experience: 5,
    session_price_piasters: 50_000,
    next_slot: null,
    ...x,
  });
  const list = [
    t("أحمد", { gender: "male", session_price_piasters: 30_000 }),
    t("Zoë", { specialties: ["grief"], next_slot: "2030-01-01T10:00:00Z", years_experience: 2 }),
    t("Amal", { languages: ["en"], years_experience: 12 }),
  ];
  const ids = (f: Partial<typeof NO_FILTERS>) => applyFilters(list, { ...NO_FILTERS, ...f }, (x) => x.display_name).map((x) => x.id);
  it("searches across spelling variants", () => {
    expect(fold("أحمَد")).toBe(fold("احمد"));
    expect(ids({ q: "احمد" })).toEqual(["أحمد"]);
    expect(ids({ q: "zoe" })).toEqual(["Zoë"]);
  });
  it("combines filters", () => {
    expect(ids({ specialties: ["grief", "trauma"] })).toEqual(["Zoë"]);
    expect(ids({ language: "ar", gender: "female" })).toEqual(["Zoë"]);
    expect(ids({ maxPrice: 30_000 })).toEqual(["أحمد"]);
  });
  it("sorts, with people who have no open time last", () => {
    expect(ids({})[0]).toBe("Zoë");
    expect(ids({ sort: "experience" })[0]).toBe("Amal");
    expect(ids({ sort: "price" })[0]).toBe("أحمد");
  });
});

describe("translations", () => {
  const shape = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(shape)
      : x && typeof x === "object"
        ? Object.fromEntries(
            Object.entries(x)
              .sort(([a], [b]) => (a < b ? -1 : 1))
              .map(([k, v]) => [k, shape(v)]),
          )
        : typeof x;
  it("Arabic has exactly the entries English has", () => {
    // apart from the sentences that only change for a woman in Arabic
    const { therapistIfWoman: aboutWomen, ...arabic } = ar;
    const { therapistIfWoman: _none, ...english } = en;
    expect(shape(arabic)).toEqual(shape(english));
    expect(Object.keys(en.therapist)).toEqual(expect.arrayContaining(Object.keys(aboutWomen)));
  });
  it("has no empty strings", () => {
    const walk = (x: unknown): string[] => (typeof x === "string" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(walk) : []);
    expect(walk(ar).filter((s) => !s.trim()).length).toBe(walk(en).filter((s) => !s.trim()).length);
  });
});

describe("api", () => {
  const store = new Map<string, string>();
  const reply = (status: number, body: unknown = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status });
  const pair = (n: number) => ({ access_token: `a${n}`, refresh_token: `r${n}`, alias: "x", track: "ANONYMOUS" });
  beforeEach(() => {
    vi.resetModules();
    store.clear();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("refreshes once for many requests that fail together, then retries them", async () => {
    store.set("rt", "r0");
    let refreshes = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, o: RequestInit) => {
        if (url.endsWith("/auth/refresh")) {
          refreshes++;
          return reply(200, pair(1));
        }
        return (o.headers as Record<string, string>).Authorization === "Bearer a1" ? reply(200, { ok: true }) : reply(401);
      }),
    );
    const { api } = await import("./api");
    expect(await Promise.all([1, 2, 3].map(() => api("/bookings")))).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(refreshes).toBe(1);
    expect(store.get("rt")).toBe("r1");
  });
  it("keeps the login when the network is down, and drops it when the server refuses it", async () => {
    store.set("rt", "r0");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("offline");
      }),
    );
    const { refresh, ApiError } = await import("./api");
    await expect(refresh()).rejects.toBeInstanceOf(ApiError);
    expect(store.get("rt")).toBe("r0");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => reply(401)),
    );
    expect(await refresh()).toBeNull();
    expect(store.has("rt")).toBe(false);
  });
  it("never shows raw server text", async () => {
    const { ApiError } = await import("./errors").then(async () => import("./api"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => reply(422, { detail: [{ msg: "Value error, invalid Egyptian mobile number" }] })),
    );
    const { api } = await import("./api");
    const e = await api("/x", { auth: false }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as InstanceType<typeof ApiError>).detail).toBe("invalid Egyptian mobile number");
    expect(errorText(new Error("KeyError: 'x'"), en)).toBe(en.errors.generic);
  });
});
