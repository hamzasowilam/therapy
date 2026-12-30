import { beforeEach, describe, expect, it, vi } from "vitest";
import { PASSWORD } from "./data";
import { handle, resetDemo } from "./server";

// The demo has to refuse what the real API refuses, or trying it out would teach the wrong thing.
const kept = new Map<string, string>();
Object.assign(globalThis, {
  sessionStorage: {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  },
});

const as = async (alias: string) => {
  const r = await handle("POST", "/auth/login", { alias, password: PASSWORD }, null);
  const token = (r.body as { access_token: string }).access_token;
  return async (method: string, path: string, body: unknown = {}) => {
    const { status, body: out } = await handle(method, path, body, token);
    return { status, body: out as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
};

describe("the demo server", () => {
  beforeEach(resetDemo);

  it("pays out only to someone with two-step login", async () => {
    const layla = await as("dr-layla");
    const later = () => vi.setSystemTime(Date.now() + 16 * 60_000); // a password counts for fifteen minutes
    vi.useFakeTimers({ toFake: ["Date"] });
    later();
    const ask = () => layla("POST", "/therapist/me/payouts", { amount_piasters: 100, idempotency_key: "k" });
    expect(await ask()).toMatchObject({ status: 403, body: { detail: "second factor required" } });
    await layla("POST", "/account/second-factor/start", { password: PASSWORD });
    await layla("POST", "/account/second-factor/confirm", { code: "123456" });
    expect(await ask()).toMatchObject({ status: 403, body: { detail: "confirm password" } });
    await layla("POST", "/account/confirm", { password: PASSWORD, code: "123456" });
    expect((await ask()).status).toBe(200);
    vi.useRealTimers();
  });

  it("wants to know what a report came to", async () => {
    const team = await as("demo-admin");
    const [report] = (await team("GET", "/admin/safety")).body;
    expect(report).toMatchObject({ kind: "conduct", refund: "OPEN", therapist_contact: null });
    expect((await team("POST", `/admin/safety/${report.id}/close`, { reason: "Spoke to them" })).status).toBe(422);
    await team("POST", `/admin/safety/${report.id}/close`, { reason: "Spoke to them", outcome: "upheld" });
    const [closed] = (await team("GET", "/admin/safety?decided=true")).body;
    expect(closed).toMatchObject({ outcome: "upheld", resolution: "Spoke to them" });
  });

  it("does not tell a therapist who complained", async () => {
    const client = await as("quiet-river-4821");
    const layla = await as("dr-layla");
    const mine = async () => (await layla("GET", "/therapist/me/earnings")).body.sessions as Record<string, unknown>[];
    const before = (await mine()).find((s) => s.booking_id === "b-done");
    await client("POST", "/bookings/b-done/dispute", { reason_code: "conduct", note: "", severe: true });
    expect((await mine()).find((s) => s.booking_id === "b-done")).toEqual(before);
    expect(Object.keys(before!)).not.toContain("client_alias");
    // a note still goes through, and the client never gets it
    const theirs = async () => (await client("GET", "/bookings/b-done")).body.takeaway as string | null;
    const kept = await theirs();
    expect((await layla("PUT", "/therapist/me/bookings/b-done/takeaway", { text: "I know it was you" })).status).toBeLessThan(300);
    expect(await theirs()).toBe(kept);
  });

  it("shows the team who is in danger, and how to reach the therapist", async () => {
    const layla = await as("dr-layla");
    await layla("POST", "/sessions/b-now/urgent-concern", { note: "Alone at home", danger: "self" });
    await layla("POST", "/sessions/b-now/urgent-concern", { note: "And sixteen", danger: "child" });
    const team = await as("demo-admin");
    const all = (await team("GET", "/admin/safety")).body as { kind: string }[];
    expect(all.find((r) => r.kind === "urgent_concern")).toMatchObject({
      dangers: ["self", "child"],
      therapist_contact: expect.any(String),
    });
  });

  it("lists licences that are about to end, and refuses one that has", async () => {
    const team = await as("demo-admin");
    expect((await team("GET", "/admin/overview")).body.licences.count).toBe(1);
    expect((await team("GET", "/admin/therapists?licence_ends=true")).body.map((t: { id: string }) => t.id)).toEqual(["omar"]);
    for (const kind of ["syndicate_id", "license"]) await team("GET", `/admin/therapists/hana/docs/${kind}`);
    const { version } = (await team("GET", "/admin/therapists/hana")).body;
    const verify = (date: object) => team("POST", "/admin/therapists/hana/verify", { version, ...date });
    expect(await verify({})).toMatchObject({ status: 422, body: { detail: "licence date required" } });
    expect(await verify({ licence_until: "2020-01-01" })).toMatchObject({ status: 422, body: { detail: "licence has ended" } });
    expect((await verify({ no_end_date: true })).status).toBe(200);
  });

  it("stops bookings and gives the money back once somebody turns out to be under 18", async () => {
    const team = await as("demo-admin");
    const layla = await as("dr-layla");
    await layla("POST", "/sessions/b-paid/urgent-concern", { danger: "child" });
    const mine = async () => (await team("GET", "/admin/safety")).body.find((r: { dangers: string[] }) => r.dangers.includes("child"));
    const stop = async () => team("POST", `/admin/safety/${(await mine()).id}/under-age`, { reason: "Said so" });
    expect((await stop()).body.sessions_refunded).toBeGreaterThan(1);
    expect(await mine()).toMatchObject({ client_stopped: true });
    expect((await stop()).status).toBe(409);
    const client = await as("quiet-river-4821");
    const slot = (await client("GET", "/therapists/omar/slots")).body[0];
    expect(await client("POST", "/bookings", { slot_id: slot.id })).toMatchObject({ status: 403, body: { detail: "under 18" } });
    expect((await client("GET", "/account/messages")).body[0].text).toContain("16000");
    const { id } = (await team("GET", "/admin/accounts?alias=quiet-river-4821")).body;
    expect((await team("POST", `/admin/accounts/${id}/booking-on`, { reason: "Showed an ID" })).status).toBe(204);
    expect((await client("POST", "/bookings", { slot_id: slot.id })).status).toBe(200);
  });

  it("keeps an answer waiting until somebody has dealt with it", async () => {
    const team = await as("demo-admin");
    expect((await team("GET", "/admin/overview")).body.replies.count).toBe(1);
    const [first] = (await team("GET", "/admin/replies")).body;
    expect(first).toMatchObject({ urgent: true, from: "client", client_alias: "olive-sparrow-7702" });
    await team("POST", `/admin/replies/${first.id}/done`);
    expect((await team("GET", "/admin/replies")).body).toEqual([]);
    expect((await team("GET", "/admin/replies?decided=true")).body[0].resolved_by).toBe("demo-admin");
  });

  it("wants agreement to the points as they read now", async () => {
    const client = await as("quiet-river-4821");
    expect(await client("POST", "/account/consent", { version: 1 })).toMatchObject({ status: 409 });
    expect((await client("POST", "/account/consent", { version: 2 })).status).toBe(204);
  });

  it("gives a therapist one session, and nobody else's", async () => {
    const layla = await as("dr-layla");
    expect((await layla("GET", "/therapist/me/bookings/b-now")).body.id).toBe("b-now");
    expect((await layla("GET", "/therapist/me/bookings/b-soon")).status).toBe(404);
  });
});
