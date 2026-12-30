// The demo's "backend": the same routes and rules as the real API, in this tab only. Dropped from production builds.
import { useLang } from "../i18n";
import {
  CONSENT_VERSION,
  type Booking,
  type CancelledBy,
  type Danger,
  type Earnings,
  type EarningState,
  type OwnSlot,
  type ProfileInput,
  type Quiz,
  type Role,
  type TokenPair,
} from "../lib/types";
import { freshState, type DemoBooking, type DemoState, type DemoTherapist, type DemoUser } from "./data";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Reply = { status: number; body: unknown };
class Fail extends Error {
  constructor(
    public status: number,
    public detail = "",
  ) {
    super(detail);
  }
}
const KEY = "sakina.demo.6";
const OTP = "123456";
const ON_CALL = "010 0000 0000";
const LIVE = ["PAID_ESCROW", "IN_PROGRESS"];
const MIN = 60_000,
  HOUR = 60 * MIN;

let state: DemoState | null = null;
function db(): DemoState {
  if (!state) {
    const saved = sessionStorage.getItem(KEY);
    state = saved ? (JSON.parse(saved) as DemoState) : freshState();
  }
  return state;
}
const save = () => sessionStorage.setItem(KEY, JSON.stringify(state));
export function resetDemo(): void {
  state = null;
  sessionStorage.removeItem(KEY);
}

const uid = (p: string) => `${p}-${crypto.randomUUID().slice(0, 8)}`;
const kept: Record<string, { id: string; saved_at: string }[]> = {}; // like the recordings, gone after a reload
const notes = new Map<string, Blob>();
const iso = (at = Date.now()) => new Date(at).toISOString();
const word = (w: { en: string; ar: string }) => w[useLang.getState().lang];
const slotOf = (s: DemoState, b: DemoBooking) => s.slots.find((x) => x.id === b.slot)!;
const therapistOf = (s: DemoState, b: DemoBooking) => s.therapists.find((t) => t.id === slotOf(s, b).therapist)!;
const aliasOf = (s: DemoState, b: DemoBooking) => s.users.find((u) => u.id === b.user)?.alias ?? "deleted";
const share = (price: number) => price - Math.round(price * 0.15);

/** What the workers do in the real system: end holds, confirm payments, start and settle sessions, complete refunds. */
function tick(s: DemoState): void {
  const now = Date.now();
  for (const b of s.bookings) {
    const slot = slotOf(s, b);
    if (b.status === "LOCKED" && b.paidAt && now >= b.paidAt) {
      b.status = "PAID_ESCROW";
      slot.status = "BOOKED";
    }
    if (b.status === "LOCKED" && now > Date.parse(b.lockUntil)) {
      b.status = "EXPIRED";
      slot.status = "OPEN";
    }
    if (b.refundAt && now >= b.refundAt && b.status !== "REFUNDED") {
      if (b.status === "PAID_ESCROW" && b.cancelledBy === "patient") slot.status = "OPEN";
      b.status = "REFUNDED";
      const d = s.disputes.find((x) => x.booking === b.id);
      if (d) d.status = "REFUNDED";
    }
    if (b.status === "PAID_ESCROW" && !b.refundAt && now >= Date.parse(slot.starts_at)) b.status = "IN_PROGRESS";
    if (b.status === "IN_PROGRESS" && now > closes(b, slot)) b.status = "COMPLETED";
  }
}
const closes = (b: DemoBooking, x: OwnSlot) => Date.parse(x.ends_at) + (b.extended ? 40 : 10) * MIN;

/** The same rules as the ledger: 85% of each session, free two days after it, less what was already asked for. */
function earnings(s: DemoState, therapist: string): Earnings {
  const HOLD = 48 * HOUR;
  const sessions = s.bookings
    .filter((b) => slotOf(s, b).therapist === therapist && ["COMPLETED", "NO_SHOW_PATIENT"].includes(b.status))
    .map((b) => {
      const x = slotOf(s, b),
        free = Date.parse(x.ends_at) + HOLD,
        d = s.disputes.find((y) => y.booking === b.id);
      const state: EarningState = d?.status === "REFUND_APPROVED" ? "refunded" : free > Date.now() ? "held" : "over"; // a longer hold is only in the total
      return {
        booking_id: b.id,
        starts_at: x.starts_at,
        price_piasters: b.price,
        fee_piasters: b.price - share(b.price),
        share_piasters: share(b.price),
        state,
        free_at: iso(free),
        missed: b.status === "NO_SHOW_PATIENT" && !b.cancelledLate,
        cancelled_late: !!b.cancelledLate,
      };
    })
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  const asked = (id: string) => s.disputes.some((y) => y.booking === id && y.status === "OPEN");
  const sum = (held: boolean) =>
    sessions
      .filter((x) => x.state !== "refunded" && (x.state === "held" || asked(x.booking_id)) === held)
      .reduce((n, x) => n + x.share_piasters, 0);
  const payouts = s.payouts
    .filter((p) => p.therapist === therapist)
    .map(({ amount_piasters, requested_at }) => ({ amount_piasters, requested_at, status: "requested" }));
  return {
    available_piasters: Math.max(0, sum(false) - payouts.reduce((n, p) => n + p.amount_piasters, 0)),
    held_piasters: sum(true),
    sessions,
    payouts: payouts.reverse(),
  };
}

const card = (t: DemoTherapist) => ({
  id: t.id,
  display_name: word(t.name),
  bio: word(t.bio),
  specialties: t.specialties,
  languages: t.languages,
  gender: t.gender,
  profession: t.profession,
  years_experience: t.years,
  session_price_piasters: t.price,
  checked_at: t.reviewed?.at ?? null,
});
const openSlots = (s: DemoState, id: string) =>
  s.slots
    .filter((x) => x.therapist === id && x.status === "OPEN" && Date.parse(x.starts_at) > Date.now() + 30 * MIN)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
const canJoin = (b: DemoBooking, x: OwnSlot) =>
  ["PAID_ESCROW", "IN_PROGRESS"].includes(b.status) &&
  !b.refundAt &&
  Date.now() >= Date.parse(x.starts_at) - 10 * MIN &&
  Date.now() <= closes(b, x);
function bookingOut(s: DemoState, b: DemoBooking): Booking {
  const x = slotOf(s, b),
    t = therapistOf(s, b),
    d = s.disputes.find((y) => y.booking === b.id);
  const refunding = !!b.refundAt && LIVE.includes(b.status);
  const start = Date.parse(x.starts_at);
  const toCome = b.status === "PAID_ESCROW" && !refunding && start > Date.now();
  // Free until a day before, and at any time after reporting this therapist.
  const reports = s.safety.filter((y) => y.booking === b.id && y.kind === "conduct");
  const inTime = start - Date.now() >= 24 * HOUR;
  const reported = reports.some((r) => !r.resolved_at);
  const free = inTime || reported;
  const report = reports.at(-1);
  return {
    id: b.id,
    status: b.status,
    therapist_id: t.id,
    therapist_name: word(t.name),
    starts_at: x.starts_at,
    ends_at: x.ends_at,
    price_piasters: b.price,
    lock_expires_at: b.lockUntil,
    can_join: canJoin(b, x),
    can_cancel: b.status === "LOCKED" || (toCome && free),
    can_cancel_late: toCome && !free,
    can_dispute: ["COMPLETED", "NO_SHOW_PATIENT"].includes(b.status) && !d && Date.now() <= Date.parse(x.ends_at) + 48 * HOUR,
    dispute_status: d?.status ?? null,
    refund_requested: refunding,
    can_report: !["LOCKED", "EXPIRED"].includes(b.status) && !b.cancelledLate && start <= Date.now(),
    reported_at: report?.created_at ?? null,
    report_closed_at: report?.resolved_at ?? null,
    cancelled_by: b.cancelledBy ?? null,
    attended: !!b.attended,
    closes_at: iso(closes(b, x)),
    short_session: d?.reason === "short_session" && !d.resolved_at,
    refund_as_reported: toCome && !inTime && reported,
    takeaway: b.takeaway?.text ?? null,
    takeaway_at: b.takeaway?.at ?? null,
  };
}
const profileOut = (t: DemoTherapist) => ({
  id: t.id,
  profession: t.profession,
  licence_number: t.licence,
  submitted_at: t.submitted,
  pending_changes: Object.keys(t.pending ?? {}).sort(),
  pending_values: t.pending ?? {},
  display_name: word(t.name),
  bio: word(t.bio),
  specialties: t.specialties,
  languages: t.languages,
  gender: t.gender,
  years_experience: t.years,
  session_price_egp: t.price / 100,
  verification_status: t.status,
  rejection_reason: t.rejection,
  has_syndicate_doc: t.docs.syndicate_id,
  has_license_doc: t.docs.license,
  on_call_phone: ON_CALL,
});
function fill(t: DemoTherapist, p: ProfileInput): void {
  const lang = useLang.getState().lang;
  const both = (text: string) => ({ en: text, ar: text });
  const checked = {
    display_name: p.display_name,
    profession: p.profession,
    licence_number: p.licence_number,
    gender: p.gender,
    years_experience: p.years_experience,
  };
  const current = {
    display_name: t.name[lang],
    profession: t.profession,
    licence_number: t.licence,
    gender: t.gender,
    years_experience: t.years,
  };
  if (t.status === "VERIFIED" || t.status === "SUSPENDED") {
    // What the team checked waits for the team; the rest changes at once.
    const changed = Object.entries(checked).filter(([k, v]) => v !== current[k as keyof typeof current]);
    t.pending = changed.length ? { ...t.pending, ...Object.fromEntries(changed) } : t.pending;
  } else apply(t, checked);
  if (p.bio !== t.bio[lang]) t.bio = both(p.bio);
  Object.assign(t, { specialties: p.specialties, languages: p.languages, price: p.session_price_egp * 100 });
}
function apply(t: DemoTherapist, x: Record<string, any>): void {
  if ("display_name" in x) t.name = { en: x.display_name, ar: x.display_name };
  if ("profession" in x) t.profession = x.profession;
  if ("licence_number" in x) t.licence = x.licence_number;
  if ("gender" in x) t.gender = x.gender;
  if ("years_experience" in x) t.years = x.years_experience;
}

const pair = (u: DemoUser): TokenPair => ({
  access_token: `demo.${btoa(JSON.stringify({ sub: u.id, role: u.role }))}.x`,
  refresh_token: u.id,
  alias: u.alias,
  track: u.track,
});
/** The code from the app, or one of the backup codes, which works once. */
const checkCode = (u: DemoUser, code: string | undefined, status: number): void => {
  if (u.factor !== "on" || code === OTP) return;
  const i = u.codes?.indexOf((code ?? "").trim().toLowerCase()) ?? -1;
  if (i < 0) throw new Fail(status, code ? "invalid code" : "code required");
  u.codes!.splice(i, 1);
};
const newCodes = (): string[] => {
  const some = (n: number) =>
    Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => "abcdefghijklmnopqrstuvwxyz23456789"[x % 34]).join("");
  return Array.from({ length: 8 }, () => `${some(5)}-${some(5)}`);
};
const sameAlias = (a: string, b: string) => a.normalize("NFC").toLowerCase() === b.normalize("NFC").toLowerCase();

function route(method: string, path: string, body: any, token: string | null): unknown {
  const s = db();
  tick(s);
  const [clean, query = ""] = path.split("?");
  const p = clean.split("/").filter(Boolean);
  const at = `${method} /${p.join("/")}`;
  const user = token?.startsWith("demo.") ? s.users.find((u) => u.id === JSON.parse(atob(token.split(".")[1])).sub) : undefined;
  const need = (role?: Role): DemoUser => {
    if (!user) throw new Fail(401);
    if (role && user.role !== role) throw new Fail(403);
    return user;
  };
  const find = <X extends { id: string }>(list: X[], id: string): X => {
    const x = list.find((y) => y.id === id);
    if (!x) throw new Fail(404);
    return x;
  };
  const free = (alias: string) => {
    if (s.users.some((u) => sameAlias(u.alias, alias))) throw new Fail(409, "alias unavailable");
  };
  const strong = (password: string, alias: string) => {
    if (new Set(password).size < 4 || /^(password|1234567890)/i.test(password) || password.toLowerCase() === alias.toLowerCase())
      throw new Fail(422, "password too common");
  };
  const add = (u: DemoUser) => {
    s.users.push(u);
    return pair(u);
  };

  switch (at) {
    case "GET /therapists":
      return s.therapists
        .filter((t) => t.status === "VERIFIED")
        .map((t) => ({ ...card(t), next_slot: openSlots(s, t.id)[0]?.starts_at ?? null }));
    case "POST /match":
      return match(s, body as Quiz);
    case "POST /demo/as":
      return pair(find(s.users, body.id));
    case "POST /demo/pay": {
      const b = find(s.bookings, body.id);
      if (b.status === "LOCKED") b.paidAt = Date.now() + 2000;
      return {};
    }
    case "POST /auth/login": {
      const u = s.users.find((x) => sameAlias(x.alias, body.alias) && x.password === body.password);
      if (!u) throw new Fail(401, "invalid alias or password");
      checkCode(u, body.code, 401);
      s.confirmed[u.id] = Date.now();
      return pair(u);
    }
    case "POST /auth/refresh": {
      const u = s.users.find((x) => x.id === body.refresh_token);
      if (!u) throw new Fail(401);
      return pair(u);
    }
    case "POST /auth/logout":
    case "POST /auth/logout-all":
      return {};
    case "POST /auth/anonymous/signup":
      strong(body.password, body.alias);
      free(body.alias);
      return add({
        id: uid("u"),
        alias: body.alias,
        password: body.password,
        role: "PATIENT",
        track: "ANONYMOUS",
        pubkeyHash: body.recovery_pubkey_hash,
        wordsMissing: body.words_saved === false,
      });
    case "POST /auth/verified/start": {
      strong(body.password, body.alias);
      free(body.alias);
      const id = uid("reg");
      s.pending[id] = {
        user: {
          id: uid("u"),
          alias: body.alias,
          password: body.password,
          role: "PATIENT",
          track: "VERIFIED",
          contact: body.email ?? body.phone,
        },
      };
      return { registration_id: id };
    }
    case "POST /auth/verified/confirm": {
      const r = s.pending[body.registration_id];
      if (!r?.user || body.otp !== OTP) throw new Fail(400, "invalid or expired code");
      delete s.pending[body.registration_id];
      return add(r.user);
    }
    case "POST /auth/verified/reset/start": {
      const id = uid("res");
      s.pending[id] = { contact: body.email ?? body.phone };
      return { reset_id: id };
    }
    case "POST /auth/verified/reset/confirm": {
      const u = s.users.find((x) => x.contact && x.contact === s.pending[body.reset_id]?.contact);
      if (!u || body.otp !== OTP) throw new Fail(400, "invalid or expired code");
      u.password = body.new_password;
      checkCode(u, undefined, 401);
      return pair(u);
    }
    case "POST /auth/recover/challenge":
      return { nonce: uid("n") };
    case "POST /auth/recover": {
      const u = s.users.find((x) => sameAlias(x.alias, body.alias) && x.pubkeyHash === body.key_hash);
      if (!u) throw new Fail(401, "recovery failed");
      u.password = body.new_password;
      checkCode(u, undefined, 401);
      return pair(u);
    }
    case "GET /bookings": {
      const u = need("PATIENT");
      return s.bookings
        .filter((b) => b.user === u.id)
        .map((b) => bookingOut(s, b))
        .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
    }
    case "POST /bookings": {
      const u = need("PATIENT"),
        slot = s.slots.find((x) => x.id === body.slot_id);
      if (u.noBooking) throw new Fail(403, "under 18");
      if (slot?.status !== "OPEN") throw new Fail(409, "slot is not available");
      if (s.bookings.filter((b) => b.user === u.id && b.status === "LOCKED").length >= 2)
        throw new Fail(429, "too many unpaid holds; finish or cancel one first");
      const b: DemoBooking = {
        id: uid("b"),
        slot: slot.id,
        user: u.id,
        status: "LOCKED",
        lockUntil: new Date(Date.now() + 10 * MIN).toISOString(),
        price: find(s.therapists, slot.therapist).price,
      };
      slot.status = "HELD";
      s.bookings.push(b);
      return bookingOut(s, b);
    }
    case "POST /demo-vault/checkout":
      return { checkout_url: `/demo-pay?booking=${token}` };
    case "POST /therapist/apply": {
      const u = need("PATIENT");
      if (u.track !== "VERIFIED") throw new Fail(403);
      if (s.bookings.some((b) => b.user === u.id && b.status !== "EXPIRED")) throw new Fail(409, "this account has sessions of its own");
      const t: DemoTherapist = {
        id: uid("t"),
        user: u.id,
        name: { en: "", ar: "" },
        bio: { en: "", ar: "" },
        profession: "psychologist",
        licence: "",
        specialties: [],
        languages: [],
        gender: null,
        years: 0,
        price: 0,
        status: "PENDING",
        rejection: null,
        docs: { syndicate_id: false, license: false },
        opened: [],
        submitted: null,
        reviewed: null,
        licenceChecked: null,
        licenceUntil: null,
        pending: null,
        history: [],
      };
      fill(t, body);
      u.role = "THERAPIST";
      s.therapists.push(t);
      return profileOut(t);
    }
  }
  if (p[0] === "therapists") {
    const t = find(s.therapists, p[1]);
    if (t.status !== "VERIFIED") throw new Fail(404);
    return p[2] === "slots" ? openSlots(s, t.id) : card(t);
  }
  if (p[0] === "bookings") return booking(s, method, p, body, need("PATIENT"), find);
  if (p[0] === "sessions") return session(s, p, body, need(), find);
  if (p[0] === "therapist") return practice(s, method, p, body, need("THERAPIST"), find);
  if (p[0] === "account") return account(s, method, p, body, need());
  if (p[0] === "admin") return admin(s, method, p, new URLSearchParams(query), body, need("ADMIN"), find);
  throw new Fail(404);
}
type Find = <X extends { id: string }>(list: X[], id: string) => X;

/** Same scoring as backend/app/core/matching.py. */
function match(s: DemoState, q: Quiz) {
  const c = s.therapists
    .filter((t) => t.status === "VERIFIED")
    .flatMap((t) => {
      const n = openSlots(s, t.id)[0];
      return n ? [{ t, next: n.starts_at }] : [];
    });
  const prices = c.map((x) => x.t.price),
    min = Math.min(...prices),
    max = Math.max(...prices);
  const speaks = (t: DemoTherapist) => q.language === "any" || t.languages.includes(q.language);
  const score = ({ t, next }: (typeof c)[number]) => {
    const spec = q.struggles.filter((x) => t.specialties.includes(x)).length / q.struggles.length;
    const pri =
      q.priority === "experience"
        ? Math.min(t.years, 20) / 20
        : q.priority === "affordability"
          ? max === min
            ? 1
            : 1 - (t.price - min) / (max - min)
          : 1 - Math.min((Date.parse(next) - Date.now()) / HOUR, 168) / 168;
    return 0.55 * spec + 0.1 * Number(q.gender_pref === "any" || t.gender === q.gender_pref) + 0.1 * Number(speaks(t)) + 0.25 * pri;
  };
  const off = (x: (typeof c)[number]) => 2 * Number(!speaks(x.t)) + Number(q.gender_pref !== "any" && x.t.gender !== q.gender_pref);
  return c
    .sort((a, b) => off(a) - off(b) || score(b) - score(a))
    .slice(0, 3)
    .map((x) => ({ therapist: card(x.t), score: score(x), next_slot: x.next }));
}

const UNDECIDED = { resolved_at: null, resolved_by: null, resolution: null };
const refund = (b: DemoBooking, by: CancelledBy) => {
  b.refundAt = Date.now() + 8000;
  b.cancelledBy = by;
  return { status: "refund_requested" };
};

function booking(s: DemoState, method: string, p: string[], body: any, u: DemoUser, find: Find): unknown {
  const b = find(s.bookings, p[1]);
  if (b.user !== u.id) throw new Fail(404);
  if (method === "GET") return bookingOut(s, b);
  if (p[2] === "takeaway") {
    delete b.takeaway;
    return undefined;
  }
  if (p[2] === "checkout-ticket") {
    if (b.status !== "LOCKED") throw new Fail(409, "booking hold is no longer active");
    if (!u.consented) throw new Fail(409, "consent required");
    return { ticket: b.id, vault_checkout_url: "/demo-vault/checkout", expires_in: 600 };
  }
  if (p[2] === "cancel") {
    if (b.status === "LOCKED") {
      b.status = "EXPIRED";
      slotOf(s, b).status = "OPEN";
      return { status: "cancelled" };
    }
    const out = bookingOut(s, b);
    if (out.can_cancel_late && body?.without_refund) {
      Object.assign(b, { status: "NO_SHOW_PATIENT", cancelledBy: "patient", cancelledLate: true });
      return { status: "cancelled" };
    }
    if (!out.can_cancel) throw new Fail(409, "too late to cancel for a refund");
    return refund(b, "patient");
  }
  if (p[2] === "safety-report") {
    s.safety.push({
      ...UNDECIDED,
      id: uid("sr"),
      booking: b.id,
      kind: "conduct",
      severe: !!body.severe,
      note: body.note,
      created_at: iso(),
    });
    return { status: "received" };
  }
  if (p[2] === "dispute") {
    if (!bookingOut(s, b).can_dispute) throw new Fail(409, "not eligible for a dispute");
    s.disputes.push({
      ...UNDECIDED,
      id: uid("d"),
      booking: b.id,
      reason: body.reason_code,
      note: body.note ?? "",
      status: "OPEN",
      created_at: iso(),
    });
    if (body.reason_code === "conduct")
      s.safety.push({
        ...UNDECIDED,
        id: uid("sr"),
        booking: b.id,
        kind: "conduct",
        severe: !!body.severe,
        note: body.note ?? "",
        created_at: iso(),
      });
    return { status: "OPEN" };
  }
  throw new Fail(404);
}

function session(s: DemoState, p: string[], body: any, u: DemoUser, find: Find): unknown {
  const b = find(s.bookings, p[1]);
  if (b.user !== u.id && therapistOf(s, b).user !== u.id) throw new Fail(404);
  if (p[2] === "voice-notes" && p[4] === "url") {
    const blob = notes.get(p[3]);
    if (!blob) throw new Fail(404, "note expired or missing");
    return { url: URL.createObjectURL(blob), expires_in: 60 };
  }
  if (p[2] === "urgent-concern") {
    const x = slotOf(s, b);
    if (Date.parse(x.starts_at) - 10 * MIN > Date.now()) throw new Fail(409, "nothing to report yet");
    const running = canJoin(b, x);
    const told: Danger[] = body?.danger ? [body.danger] : [];
    const before = s.safety.find((y) => y.booking === b.id && y.kind === "urgent_concern" && !y.resolved_at);
    const news = !before || !!body?.note?.trim() || told.some((d) => !before.dangers?.includes(d));
    if (before)
      Object.assign(before, {
        note: [before.note, body?.note].filter(Boolean).join("\n\n"),
        dangers: [...new Set([...(before.dangers ?? []), ...told])],
      });
    else
      s.safety.push({
        ...UNDECIDED,
        id: uid("sr"),
        booking: b.id,
        kind: "urgent_concern",
        dangers: told,
        note: body?.note ?? "",
        created_at: iso(),
      });
    if (running) b.extended = true;
    if (running && body?.show_numbers) void import("./realtime").then((d) => d.demoHelp(b.id));
    return { on_call_phone: ON_CALL, open_until: running ? iso(closes(b, x)) : null, news };
  }
  if (!canJoin(b, slotOf(s, b))) throw new Fail(425, "outside the session window");
  if (p[4] === "save") {
    (kept[u.id] ??= []).push({ id: p[3], saved_at: iso() });
    return { saved: true };
  }
  if (p[2] === "voice-notes") {
    const id = uid("note");
    notes.set(id, body as Blob);
    return { note_id: id };
  }
  throw new Fail(404);
}

const canLeaveNote = (s: DemoState, b: DemoBooking) =>
  ["IN_PROGRESS", "COMPLETED"].includes(b.status) &&
  Date.parse(slotOf(s, b).starts_at) <= Date.now() &&
  Date.now() <= Date.parse(slotOf(s, b).ends_at) + 48 * HOUR;
const complained = (s: DemoState, b: DemoBooking) => {
  const { therapist } = slotOf(s, b);
  const theirs = s.bookings.filter((x) => x.user === b.user && slotOf(s, x).therapist === therapist).map((x) => x.id);
  return s.disputes.some((y) => y.booking === b.id) || s.safety.some((y) => y.kind === "conduct" && theirs.includes(y.booking));
};
/** A client is only refunded this late after a report, so the therapist is not told that the client cancelled. */
const cancelledBy = (s: DemoState, b: DemoBooking) =>
  b.cancelledBy === "patient" && b.refundAt && Date.parse(slotOf(s, b).starts_at) - b.refundAt < 24 * HOUR
    ? "platform"
    : (b.cancelledBy ?? null);

function practice(s: DemoState, method: string, p: string[], body: any, u: DemoUser, find: Find): unknown {
  const t = s.therapists.find((x) => x.user === u.id);
  if (!t) throw new Fail(404);
  const mine = s.slots.filter((x) => x.therapist === t.id);
  if (!p[2]) {
    if (method === "PUT") fill(t, body);
    return profileOut(t);
  }
  if (p[2] === "kyc") {
    if (t.status === "DECLINED") throw new Fail(403, "application declined");
    t.docs[p[3] as "license" | "syndicate_id"] = true;
    if (t.docs.license && t.docs.syndicate_id && ["PENDING", "REJECTED"].includes(t.status)) {
      t.status = "UNDER_REVIEW";
      t.rejection = null;
      t.submitted = iso();
      t.opened = [];
    }
    return { status: t.status };
  }
  if (p[2] === "slots") {
    if (method === "GET")
      return mine
        .filter((x) => x.status !== "CANCELLED" && Date.parse(x.ends_at) > Date.now())
        .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    if (method === "DELETE") {
      const x = find(mine, p[3]);
      if (x.status !== "OPEN") throw new Fail(409);
      x.status = "CANCELLED";
      return undefined;
    }
    if (p[3] === "remove") {
      const done = mine.filter((x) => body.ids.includes(x.id) && x.status === "OPEN");
      done.forEach((x) => {
        x.status = "CANCELLED";
      });
      return { removed: done.map((x) => x.id) };
    }
    if (t.status !== "VERIFIED") throw new Fail(403);
    const added: OwnSlot[] = [],
      skipped: string[] = [];
    for (const one of p[3] === "batch" ? body.slots : [body]) {
      const start = Date.parse(one.starts_at),
        end = start + one.minutes * MIN;
      const taken = s.slots.some(
        (x) => x.therapist === t.id && x.status !== "CANCELLED" && start < Date.parse(x.ends_at) && end > Date.parse(x.starts_at),
      );
      if (taken) {
        skipped.push(one.starts_at);
        continue;
      }
      const x = { id: uid("s"), therapist: t.id, starts_at: iso(start), ends_at: iso(end), status: "OPEN" as const };
      s.slots.push(x);
      added.push(x);
    }
    if (p[3] === "batch") return { added, skipped };
    if (skipped.length) throw new Fail(409, "overlaps an existing slot");
    return added[0];
  }
  if (p[2] === "bookings" && p[4] === "takeaway") {
    const b = find(s.bookings, p[3]);
    if (slotOf(s, b).therapist !== t.id) throw new Fail(404);
    if (!canLeaveNote(s, b)) throw new Fail(409, "too late to leave a note");
    // after a complaint the answer is the same, and the client keeps what was there before
    b.takeaway = { text: complained(s, b) ? (b.takeaway?.text ?? "") : body.text, at: iso() };
    return undefined;
  }
  if (p[2] === "bookings" && p[4] === "cancel") {
    const b = find(s.bookings, p[3]);
    if (slotOf(s, b).therapist !== t.id || b.status !== "PAID_ESCROW") throw new Fail(409, "booking cannot be cancelled");
    slotOf(s, b).status = "CANCELLED";
    return refund(b, "therapist");
  }
  if (p[2] === "bookings") {
    const all = s.bookings
      .filter((b) => slotOf(s, b).therapist === t.id && !["LOCKED", "EXPIRED"].includes(b.status))
      .map((b) => {
        const x = slotOf(s, b);
        return {
          id: b.id,
          patient_alias: aliasOf(s, b),
          status: b.status,
          starts_at: x.starts_at,
          ends_at: x.ends_at,
          closes_at: iso(closes(b, x)),
          can_join: canJoin(b, x),
          can_cancel: b.status === "PAID_ESCROW" && !b.refundAt,
          refund_requested: !!b.refundAt && LIVE.includes(b.status),
          cancelled_by: cancelledBy(s, b),
          wait_until: iso(Date.parse(x.starts_at) + 15 * MIN),
          can_leave_note: canLeaveNote(s, b),
          note_left_at: b.takeaway?.at ?? null,
          can_raise_concern: !b.cancelledBy && Date.parse(x.starts_at) - 10 * MIN <= Date.now(),
          concern_at: s.safety.find((y) => y.booking === b.id && y.kind === "urgent_concern")?.created_at ?? null,
        };
      })
      .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
    return p[3] ? find(all, p[3]) : all;
  }
  if (p[2] === "earnings") return earnings(s, t.id);
  if (p[2] === "payouts") {
    if (u.factor !== "on") throw new Fail(403, "second factor required");
    if ((s.confirmed[u.id] ?? 0) < Date.now() - 15 * MIN) throw new Fail(403, "confirm password");
    if (s.payouts.some((x) => x.key === body.idempotency_key)) return { status: "recorded" };
    if (body.amount_piasters > earnings(s, t.id).available_piasters) throw new Fail(409, "insufficient available balance");
    s.payouts.push({ key: body.idempotency_key, therapist: t.id, amount_piasters: body.amount_piasters, requested_at: iso() });
    return { status: "recorded" };
  }
  throw new Fail(404);
}

function account(s: DemoState, method: string, p: string[], body: any, u: DemoUser): unknown {
  const check = (password: string) => {
    if (password !== u.password) throw new Fail(403, "wrong password");
  };
  switch (`${method} ${p[1] ?? ""}`) {
    case "GET ":
      return {
        alias: u.alias,
        track: u.track,
        role: u.role,
        consented: !!u.consented,
        words_missing: !!u.wordsMissing,
        recovery_changed_at: u.wordsChangedAt ?? null,
        second_factor: u.factor === "on",
        second_factor_required: false,
      };
    case "POST consent":
      if (body.version !== CONSENT_VERSION) throw new Fail(409, "consent has changed");
      u.consented = true;
      return undefined;
    case "POST confirm":
      check(body.password);
      checkCode(u, body.code, 403);
      s.confirmed[u.id] = Date.now();
      return undefined;
    case "POST password":
      check(body.current);
      checkCode(u, body.code, 403);
      u.password = body.new;
      return pair(u);
    case "GET devices":
      return [
        { id: "this", kind: "computer", since: Date.now() / 1000 - 3600, seen: Date.now() / 1000, current: true },
        ...(s.confirmed.other
          ? []
          : [{ id: "other", kind: "phone", since: Date.now() / 1000 - 9 * 86_400, seen: Date.now() / 1000 - 86_400, current: false }]),
      ];
    case "DELETE devices":
      s.confirmed.other = 1;
      return undefined;
    case "GET voice-notes":
      if (!p[2]) return kept[u.id] ?? [];
      if (!notes.has(p[2])) throw new Fail(404, "note expired or missing");
      return { url: URL.createObjectURL(notes.get(p[2])!), expires_in: 60 };
    case "DELETE voice-notes":
      kept[u.id] = (kept[u.id] ?? []).filter((n) => n.id !== p[2]);
      return undefined;
    case "POST second-factor":
      if (p[2] === "start") {
        check(body.password);
        u.factor = "pending";
        return { secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/Sakina:demo?secret=JBSWY3DPEHPK3PXP&issuer=Sakina" };
      }
      if (p[2] === "off" || p[2] === "backup-codes") {
        check(body.password);
        checkCode(u, body.code, 403);
        if (p[2] === "backup-codes") return { backup_codes: (u.codes = newCodes()) };
        u.factor = u.codes = undefined;
        return pair(u);
      }
      if (body.code !== OTP) throw new Fail(400, "invalid code");
      u.factor = "on";
      u.codes = newCodes();
      return { ...pair(u), backup_codes: u.codes };
    case "GET messages":
      return (u.messages ?? []).filter((m) => !m.read_at).map(({ id, text, sent_at }) => ({ id, text, sent_at }));
    case "POST messages": {
      const m = u.messages?.find((x) => x.id === p[2]);
      if (!m) throw new Fail(404);
      m.read_at ??= iso();
      if (p[3] !== "reply") return undefined;
      if (m.reply) throw new Fail(409, "already answered");
      Object.assign(m, {
        reply: body.text,
        replied_at: iso(),
        urgent: s.safety.some((x) => x.booking === m.booking && !x.resolved_at),
      });
      return undefined;
    }
    case "POST recovery-words":
      if (u.track === "VERIFIED") throw new Fail(409, "this account is recovered with its phone or email");
      check(body.password);
      checkCode(u, body.code, 403);
      u.pubkeyHash = body.recovery_pubkey_hash;
      u.wordsChangedAt = iso();
      u.wordsMissing = false;
      return undefined;
    case "POST delete":
      check(body.password);
      checkCode(u, body.code, 403);
      if (u.role === "ADMIN" || s.therapists.some((t) => t.user === u.id && ["VERIFIED", "SUSPENDED"].includes(t.status)))
        throw new Fail(409, "staff accounts are closed by the team");
      s.therapists = s.therapists.filter((t) => t.user !== u.id);
      if (s.bookings.some((b) => b.user === u.id && ["LOCKED", "PAID_ESCROW", "IN_PROGRESS"].includes(b.status)))
        throw new Fail(409, "open bookings or reports");
      s.users.splice(s.users.indexOf(u), 1);
      return undefined;
  }
  throw new Fail(404);
}

function admin(s: DemoState, method: string, p: string[], q: URLSearchParams, body: any, me: DemoUser, find: Find): unknown {
  const decide = (x: { resolved_at: string | null; resolved_by: string | null; resolution: string | null }) => {
    if (x.resolved_at) throw new Fail(409, "already resolved");
    Object.assign(x, { resolved_at: iso(), resolved_by: me.alias, resolution: body.reason });
  };
  /** What can't be undone, or lets clients in, wants a password typed in the last minutes. */
  const fresh = () => {
    if ((s.confirmed[me.id] ?? 0) < Date.now() - 15 * MIN) throw new Fail(403, "confirm password");
  };
  const written = s.users.flatMap((u) => (u.messages ?? []).map((m) => ({ m, u })));
  const about = (id: string) => {
    const b = find(s.bookings, id),
      t = therapistOf(s, b),
      x = slotOf(s, b);
    return {
      booking_id: b.id,
      therapist_id: t.id,
      therapist_name: word(t.name),
      therapist_status: t.status,
      client_alias: aliasOf(s, b),
      session_at: x.starts_at,
      amount_piasters: b.price,
      booking_status: b.status,
      client_joined: b.attended ? x.starts_at : null,
      therapist_joined: iso(Date.parse(x.starts_at) - 2 * MIN),
      together_s: b.attended ? 47 * 60 : 0,
      messages: s.users
        .flatMap((u) => u.messages ?? [])
        .filter((m) => m.booking === id)
        .map(({ id, to, text, sent_at, read_at, reply, replied_at }) => ({ id, to, text, sent_at, read_at, reply, replied_at }))
        .sort((a, c) => a.sent_at.localeCompare(c.sent_at)),
    };
  };
  const decided = q.get("decided") === "true";
  const licenceEnds = (t: DemoTherapist) =>
    t.status === "VERIFIED" && !!t.licenceUntil && t.licenceUntil < iso(Date.now() + 30 * 24 * HOUR).slice(0, 10);
  const openFor = (list: { booking: string; resolved_at: string | null }[], id: string) =>
    list.some((x) => x.booking === id && !x.resolved_at);
  if (p[1] === "overview") {
    const waiting = (dates: (string | null)[]) => ({ count: dates.length, oldest: dates.sort()[0] ?? null });
    return {
      safety: waiting(s.safety.filter((x) => !x.resolved_at).map((x) => x.created_at)),
      replies: waiting(written.filter(({ m }) => m.reply && !m.resolved_at).map(({ m }) => m.replied_at)),
      refunds: waiting(s.disputes.filter((x) => x.status === "OPEN").map((x) => x.created_at)),
      applications: waiting(s.therapists.filter((t) => t.status === "UNDER_REVIEW").map((t) => t.submitted)),
      changes: waiting(s.therapists.filter((t) => t.status === "VERIFIED" && t.pending).map((t) => t.submitted)),
      payments: waiting([]),
      licences: waiting(s.therapists.filter(licenceEnds).map(() => iso())),
    };
  }
  if (p[1] === "payments") return [];
  if (p[1] === "audit") {
    const cases = [
      ...s.safety.map((x) => ({ x, action: "safety_report_closed", target_type: "safety_report" })),
      ...s.disputes.map((x) => ({
        x,
        action: x.status === "REJECTED" ? "refund_refused" : "refund_approved",
        target_type: "dispute",
      })),
    ].flatMap(({ x, action, target_type }) => {
      if (!x.resolved_at) return [];
      const { therapist_id, therapist_name, client_alias, amount_piasters } = about(x.booking);
      return [
        {
          at: x.resolved_at,
          by: x.resolved_by ?? "",
          action,
          reason: x.resolution,
          outcome: "outcome" in x ? x.outcome : "status" in x ? x.status : null,
          target_type,
          target_id: x.id,
          therapist_id,
          therapist_name,
          client_alias,
          amount_piasters: target_type === "dispute" ? amount_piasters : undefined,
        },
      ];
    });
    const therapists = s.therapists.flatMap((t) =>
      t.history.map((h) => ({
        ...h,
        target_type: "therapist",
        target_id: t.id,
        therapist_id: t.id,
        therapist_name: word(t.name),
      })),
    );
    const reads = q.get("reads") === "true";
    const rest = s.log.filter((x) => reads || !["note_read", "document_opened", "signed_in"].includes(x.action));
    if (q.has("before")) return [];
    type Row = { at: string; by: string; therapist_name?: string; client_alias?: string };
    const who = (q.get("who") ?? "").trim().toLowerCase();
    const until = q.get("until") ?? "9999";
    return ([...cases, ...therapists, ...rest] as Row[])
      .filter((x) => x.at < until)
      .filter(
        (x) =>
          !who ||
          (x.therapist_name ?? "").toLowerCase().includes(who) ||
          x.by.toLowerCase() === who ||
          (x.client_alias ?? "").toLowerCase() === who,
      )
      .sort((a, b) => b.at.localeCompare(a.at))
      .map((x, i, all) => ({ ...x, id: all.length - i }));
  }
  const record = (
    action: string,
    target_type: string,
    target_id: string,
    reason: string | null = null,
    client_alias?: string,
    message?: string,
  ) => void s.log.push({ at: iso(), by: me.alias, action, reason, target_type, target_id, client_alias, message });
  if (p[1] === "messages") {
    const b = find(s.bookings, body.booking_id);
    const u = find(s.users, body.to === "client" ? b.user : therapistOf(s, b).user);
    const sent = { ...UNDECIDED, id: uid("m"), to: body.to, text: body.text, sent_at: iso(), read_at: null, reply: null, replied_at: null };
    (u.messages ??= []).push({ ...sent, booking: b.id });
    record("message_sent", "account", u.id, null, u.alias, body.text);
    return { status: "sent" };
  }
  if (p[1] === "replies") {
    if (method === "POST") {
      const m = written.find((x) => x.m.id === p[2])?.m;
      if (!m?.reply) throw new Fail(404);
      if (m.resolved_at) throw new Fail(409, "already resolved");
      Object.assign(m, { resolved_at: iso(), resolved_by: me.alias });
      record("reply_handled", "team_message", m.id, null, written.find((x) => x.m === m)?.u.alias);
      return { status: "done" };
    }
    return written
      .filter(({ m }) => m.reply && !!m.resolved_at === decided)
      .map(({ m, u }) => {
        const { booking_id, therapist_id, therapist_name } = about(m.booking);
        return {
          id: m.id,
          booking_id,
          therapist_id,
          therapist_name,
          from: m.to,
          client_alias: m.to === "client" ? u.alias : null,
          urgent: !!m.urgent,
          text: m.text,
          sent_at: m.sent_at,
          reply: m.reply,
          created_at: m.replied_at ?? "",
          resolved_at: m.resolved_at,
          resolved_by: m.resolved_by,
          resolution: null,
        };
      })
      .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.created_at.localeCompare(b.created_at));
  }
  if (p[1] === "accounts") {
    if (method === "GET") {
      const u = s.users.find((x) => sameAlias(x.alias, q.get("alias") ?? ""));
      if (!u) throw new Fail(404);
      return {
        id: u.id,
        alias: u.alias,
        role: u.role,
        track: u.track,
        second_factor: u.factor === "on",
        no_booking: !!u.noBooking,
        created_at: iso(Date.now() - 40 * 24 * HOUR),
      };
    }
    if (p[2] === me.id) throw new Fail(409, "not your own account");
    fresh();
    const u = find(s.users, p[2]);
    if (p[3] === "second-factor-off") {
      if (u.factor !== "on") throw new Fail(409, "second factor is off");
      u.factor = u.codes = undefined;
      record("second_factor_reset", "account", u.id, body.reason, u.alias);
    } else if (p[3] === "booking-on") {
      if (!u.noBooking) throw new Fail(409, "already resolved");
      u.noBooking = false;
      record("booking_allowed", "account", u.id, body.reason, u.alias);
    } else {
      if (s.therapists.some((t) => t.user === u.id && t.status === "VERIFIED"))
        throw new Fail(409, "staff accounts are closed by the team");
      if (s.bookings.some((b) => b.user === u.id && ["LOCKED", ...LIVE].includes(b.status)))
        throw new Fail(409, "open bookings or reports");
      s.users.splice(s.users.indexOf(u), 1);
      record("account_closed", "account", u.id, body.reason);
    }
    return undefined;
  }
  if (p[1] === "safety") {
    if (method === "POST") {
      const r = find(s.safety, p[2]);
      if (p[3] === "under-age") {
        fresh();
        const b = find(s.bookings, r.booking);
        const u = find(s.users, b.user);
        if (r.kind !== "urgent_concern") throw new Fail(404);
        if (u.noBooking) throw new Fail(409, "already resolved");
        if (canJoin(b, slotOf(s, b))) throw new Fail(409, "the session is still on");
        const owed = s.bookings.filter((x) => x.user === u.id && !x.refundAt && (x === b || LIVE.includes(x.status)));
        owed.forEach((x) => refund(x, "platform"));
        u.noBooking = true;
        const text = word({
          en: "Sakina is for people aged 18 or older, so we have cancelled your sessions and refunded what you paid. You did nothing wrong. The child helpline on 16000 is open all day. If you’re in danger now, call 123.",
          ar: "سكينة لمن بلغوا 18 عامًا أو أكثر، لذا ألغينا جلساتك ورددنا ما دفعته. أنت لم تخطئ في شيء. خط نجدة الطفل على الرقم 16000 يعمل طوال اليوم، وإذا كنت في خطر الآن فاتصل بالرقم 123.",
        });
        const sent = {
          ...UNDECIDED,
          id: uid("m"),
          to: "client" as const,
          text,
          sent_at: iso(),
          read_at: null,
          reply: null,
          replied_at: null,
        };
        (u.messages ??= []).push({ ...sent, booking: b.id });
        record("client_under_age", "safety_report", r.id, body.reason, u.alias);
        return { sessions_refunded: owed.length };
      }
      if (r.kind === "conduct" && !body.outcome) throw new Fail(422, "outcome required");
      decide(r);
      if (r.kind === "conduct") r.outcome = body.outcome;
      return { status: "closed" };
    }
    return s.safety
      .filter((x) => !!x.resolved_at === decided)
      .map(({ booking, ...x }) => ({
        ...about(booking),
        ...x,
        severe: !!x.severe,
        dangers: x.dangers ?? [],
        client_stopped: !!s.users.find((u) => u.alias === about(booking).client_alias)?.noBooking,
        outcome: x.outcome ?? null,
        refund: s.disputes.find((d) => d.booking === booking)?.status ?? null,
        therapist_contact: x.kind === "urgent_concern" && !x.resolved_at ? "01000000001" : null,
      }));
  }
  if (p[1] === "disputes") {
    if (method === "GET")
      return s.disputes
        .filter((d) => (d.status !== "OPEN") === decided)
        .map(({ booking, reason, ...d }) => ({
          ...about(booking),
          ...d,
          reason_code: reason,
          other_open: openFor(s.safety, booking),
        }));
    const d = find(s.disputes, p[2]);
    if (p[3] === "approve-refund") fresh();
    decide(d);
    if (p[3] === "reject") d.status = "REJECTED";
    else {
      d.status = "REFUND_APPROVED";
      find(s.bookings, d.booking).refundAt = Date.now() + 8000;
    }
    return { status: d.status };
  }
  if (p[1] !== "therapists") throw new Fail(404);
  const versionOf = (t: DemoTherapist) => JSON.stringify([t.name, t.profession, t.licence, t.gender, t.years, t.submitted, t.pending]);
  const same = (t: DemoTherapist) => {
    if (body?.version !== versionOf(t)) throw new Fail(409, "changed since you opened it");
  };
  const paid = (t: DemoTherapist) => s.bookings.filter((b) => slotOf(s, b).therapist === t.id && LIVE.includes(b.status) && !b.refundAt);
  const started = (b: DemoBooking) => Date.parse(slotOf(s, b).starts_at) <= Date.now();
  const row = (t: DemoTherapist) => ({
    ...profileOut(t),
    version: versionOf(t),
    session_price_piasters: t.price,
    created_at: t.submitted ?? iso(),
    reviewed_at: t.reviewed?.at ?? null,
    reviewed_by: t.reviewed?.by ?? null,
    licence_checked_at: t.licenceChecked,
    licence_until: t.licenceUntil,
    pending_changes: t.pending,
    upcoming_sessions: paid(t).filter((b) => !started(b)).length,
    running_session:
      paid(t)
        .filter(started)
        .map((b) => slotOf(s, b).starts_at)[0] ?? null,
  });
  if (!p[2])
    return s.therapists
      .filter((t) => (!q.get("status") || t.status === q.get("status")) && (q.get("changes") !== "true" || t.pending))
      .filter((t) => q.get("licence_ends") !== "true" || licenceEnds(t))
      .filter((t) => `${t.name.en} ${t.name.ar} ${t.licence}`.toLowerCase().includes((q.get("name") ?? "").trim().toLowerCase()))
      .map(row);
  const t = find(s.therapists, p[2]);
  if (!p[3]) {
    const mine = (x: { booking: string }) => slotOf(s, find(s.bookings, x.booking)).therapist === t.id;
    const line = (x: (typeof s.disputes)[number] | (typeof s.safety)[number], kind: "conduct" | "refund") => ({
      id: x.id,
      kind,
      created_at: x.created_at,
      resolved_at: x.resolved_at,
      resolution: x.resolution,
      reason_code: "reason" in x ? x.reason : "conduct",
      result: x.resolved_at ? ("outcome" in x ? x.outcome : "status" in x ? x.status : null) : null,
      session_at: slotOf(s, find(s.bookings, x.booking)).starts_at,
    });
    const reports = [
      ...s.safety.filter((x) => x.kind === "conduct" && mine(x)).map((x) => line(x, "conduct")),
      ...s.disputes.filter(mine).map((x) => line(x, "refund")),
    ].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { ...row(t), legal_name: word(t.name).replace(/^(Dr\.|د\.) /, ""), history: t.history, reports };
  }
  if (p[3] === "docs") {
    t.opened.push(p[4]);
    record("document_opened", "therapist", t.id);
    return {
      url: URL.createObjectURL(new Blob([`Sample document for ${t.name.en}: ${p[4]}. Demo only.`], { type: "text/plain" })),
      expires_in: 60,
    };
  }
  const note = (action: string) => {
    t.reviewed = { at: iso(), by: me.alias };
    t.history.unshift({ at: iso(), by: me.alias, action, reason: body?.reason ?? null });
  };
  const checkedLicence = () => {
    if (!body.licence_until && !body.no_end_date) throw new Fail(422, "licence date required");
    if (body.licence_until && body.licence_until < iso().slice(0, 10)) throw new Fail(422, "licence has ended");
    t.licenceChecked = iso();
    t.licenceUntil = body.licence_until ?? null;
  };
  if (p[3] === "licence") {
    checkedLicence();
    t.history.unshift({ at: iso(), by: me.alias, action: "licence_date_changed", reason: body.reason });
    return undefined;
  }
  if (["verify", "changes", "suspend"].includes(p[3])) fresh();
  if (p[3] === "verify") {
    if (t.status === "UNDER_REVIEW" && !["syndicate_id", "license"].every((k) => t.opened.includes(k)))
      throw new Fail(409, "open both documents first");
    if (t.status === "SUSPENDED" && !body?.reason) throw new Fail(422, "reason required");
    if (t.status === "UNDER_REVIEW") {
      same(t);
      checkedLicence();
    }
    note(t.status === "SUSPENDED" ? "reinstated" : "verified");
    t.status = "VERIFIED";
    t.rejection = null;
  }
  if (p[3] === "reject") {
    note(body.final ? "declined" : t.status === "DECLINED" ? "reopened" : "rejected");
    const both = t.docs.license && t.docs.syndicate_id;
    t.status = body.final ? "DECLINED" : t.status === "DECLINED" && both ? "UNDER_REVIEW" : "REJECTED";
    t.rejection = body.reason;
  }
  if (p[3] === "changes") {
    same(t);
    if (body.approve) {
      if ("licence_number" in (t.pending ?? {})) checkedLicence();
      apply(t, t.pending ?? {});
    }
    t.pending = null;
    note(body.approve ? "changes_approved" : "changes_refused");
  }
  if (p[3] === "suspend") {
    const owed = paid(t);
    owed.forEach((b) => refund(b, "platform"));
    t.status = "SUSPENDED";
    t.rejection = body.reason;
    note("suspended");
    return { status: t.status, sessions_cancelled: owed.length };
  }
  return { status: t.status };
}

export async function handle(method: string, path: string, body: unknown, token: string | null): Promise<Reply> {
  await new Promise((r) => setTimeout(r, 160)); // long enough to see loading states
  let input = body;
  if (path === "/auth/recover") {
    // the real server also checks the signature
    const raw = Uint8Array.from((body as { public_key: string }).public_key.match(/../g) ?? [], (h) => parseInt(h, 16));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
    input = { ...(body as object), key_hash: Array.from(digest, (x) => x.toString(16).padStart(2, "0")).join("") };
  }
  try {
    const out = route(method, path, input, token);
    save();
    return { status: out === undefined ? 204 : 200, body: structuredClone(out) };
  } catch (e) {
    if (e instanceof Fail) return { status: e.status, body: { detail: e.detail } };
    throw e;
  }
}
