/** The parts that keep something open: timers, the microphone, the chat connection, and the login. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, tokens } from "./api";
import { logOut, onLogOut, useAuth } from "./auth";
import { openChat, type ChatHandlers } from "./chat";
import { learnClock, serverNow } from "./clock";
import { askBeforeClosing, onTripleShift, quickExit } from "./exit";
import { poll } from "./hooks";
import { createRecorder } from "./recorder";
import type { TokenPair } from "./types";

const page = Object.assign(new EventTarget(), { hidden: false, documentElement: { lang: "", dir: "" } });
const session = new Map<string, string>();
const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const pair = { access_token: "a.e30.c", refresh_token: "r1", alias: "x", track: "anonymous" } as unknown as TokenPair;

beforeEach(() => {
  vi.useFakeTimers();
  page.hidden = false;
  vi.stubGlobal("document", page);
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => session.get(k) ?? null,
    setItem: (k: string, v: string) => void session.set(k, v),
    removeItem: (k: string) => void session.delete(k),
  });
});
afterEach(() => {
  tokens.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("poll", () => {
  it("waits for an answer before asking again", async () => {
    let answer = () => {};
    const fn = vi.fn(() => new Promise<void>((r) => (answer = r)));
    const stop = poll(fn, 1000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fn).toHaveBeenCalledTimes(1);
    answer();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fn).toHaveBeenCalledTimes(2);
    stop();
  });
  it("rests while the tab is hidden and asks at once on return", async () => {
    const fn = vi.fn();
    const stop = poll(fn, 1000);
    page.hidden = true;
    page.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fn).not.toHaveBeenCalled();
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("leaving the site", () => {
  const leave = (idx: number) => {
    const win = new EventTarget();
    const replace = vi.fn();
    const go = vi.fn();
    vi.stubGlobal("addEventListener", win.addEventListener.bind(win));
    vi.stubGlobal("removeEventListener", win.removeEventListener.bind(win));
    vi.stubGlobal("location", { replace });
    vi.stubGlobal("history", { state: { idx }, go });
    Object.assign(page, { body: { hidden: false } });
    Object.assign(sessionStorage, { clear: () => session.clear() });
    const asked = () => !win.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    return { win, replace, go, asked };
  };
  it("never asks first, even during a call", () => {
    const { replace, asked } = leave(0);
    askBeforeClosing();
    expect(asked()).toBe(true); // closing the tab by accident does ask
    quickExit();
    expect(asked()).toBe(false);
    expect(replace).toHaveBeenCalledTimes(1);
  });
  it("goes back to where the visit began before it leaves", () => {
    const { win, replace, go } = leave(3);
    quickExit();
    expect(go).toHaveBeenCalledWith(-3);
    expect(replace).not.toHaveBeenCalled();
    win.dispatchEvent(new Event("popstate"));
    expect(replace).toHaveBeenCalled();
  });
  it("leaves all the same when the steps back go nowhere", () => {
    const { replace } = leave(3);
    quickExit();
    vi.advanceTimersByTime(250);
    expect(replace).toHaveBeenCalled();
  });
});

describe("the server's clock", () => {
  afterEach(() => learnClock(new Date(Date.now()).toUTCString(), Date.now()));
  it("corrects a phone that is an hour off, and leaves a good clock alone", () => {
    vi.setSystemTime(new Date("2030-01-01T10:00:00.500Z"));
    learnClock("Tue, 01 Jan 2030 11:00:00 GMT", Date.now());
    expect(serverNow() - Date.now()).toBe(3_600_000);
    learnClock("Tue, 01 Jan 2030 10:00:01 GMT", Date.now());
    expect(serverNow()).toBe(Date.now());
  });
  it("learns nothing from a slow answer or a missing header", () => {
    learnClock(null, Date.now());
    learnClock(new Date(Date.now() + 3_600_000).toUTCString(), Date.now() - 6000);
    expect(serverNow()).toBe(Date.now());
  });
});

describe("requests", () => {
  it("give up on a server that never answers", async () => {
    vi.useRealTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort());
    vi.stubGlobal("fetch", (_: string, o: RequestInit) => (o.signal?.aborted ? Promise.reject(o.signal.reason) : new Promise(() => {})));
    await expect(api("/therapists", { auth: false })).rejects.toMatchObject({ status: 0 });
    expect(timeout).toHaveBeenCalledWith(30_000);
    timeout.mockRestore();
  });
});

describe("quick exit key", () => {
  const press = (t: EventTarget, type: string, key: string) => t.dispatchEvent(Object.assign(new Event(type), { key, repeat: false }));
  const shift = (t: EventTarget) => (press(t, "keydown", "Shift"), press(t, "keyup", "Shift"));
  it("acts on three presses of Shift, not on capital letters or slow presses", () => {
    const act = vi.fn();
    const t = new EventTarget();
    const off = onTripleShift(act, t as unknown as Window);
    for (const letter of "ABCD") {
      press(t, "keydown", "Shift");
      press(t, "keydown", letter);
      press(t, "keyup", "Shift");
    }
    shift(t);
    vi.advanceTimersByTime(2000);
    shift(t);
    shift(t);
    expect(act).not.toHaveBeenCalled();
    shift(t);
    expect(act).toHaveBeenCalledTimes(1);
    off();
    shift(t);
    expect(act).toHaveBeenCalledTimes(1);
  });
});

describe("voice note recorder", () => {
  class FakeRecorder {
    static isTypeSupported = () => true;
    mimeType = "audio/webm;codecs=opus";
    ondataavailable = (_: { data: Blob }) => {};
    onstop = () => {};
    start = () => {};
    stop = () => {
      this.ondataavailable({ data: new Blob(["sound"]) });
      this.onstop();
    };
  }
  const mic = () => {
    const stop = vi.fn();
    return { stop, stream: { getTracks: () => [{ stop }] } as unknown as MediaStream };
  };
  beforeEach(() => vi.stubGlobal("MediaRecorder", FakeRecorder));

  it("returns the note and lets go of the microphone", async () => {
    const m = mic();
    const r = createRecorder(async () => m.stream);
    expect(await r.start()).toBe(true);
    expect(await r.start()).toBe(false);
    vi.advanceTimersByTime(3000);
    const note = await r.stop(true);
    expect(note).toMatchObject({ ms: 3000, blob: { type: "audio/webm" } });
    expect(m.stop).toHaveBeenCalledTimes(1);
  });
  it("lets go of a microphone granted after the page was left", async () => {
    const m = mic();
    let grant = (_: MediaStream) => {};
    const r = createRecorder(() => new Promise((res) => (grant = res)));
    const started = r.start();
    r.close();
    grant(m.stream);
    expect(await started).toBe(false);
    expect(m.stop).toHaveBeenCalledTimes(1);
  });
  it("never starts a note thrown away while the browser still asks, and the next one works", async () => {
    const m = mic();
    const grants: ((s: MediaStream) => void)[] = [];
    const r = createRecorder(() => new Promise((res) => void grants.push(res)));
    const first = r.start();
    await r.stop(false);
    grants[0](m.stream);
    expect(await first).toBe(false);
    expect(m.stop).toHaveBeenCalledTimes(1);
    const second = r.start();
    grants[1](m.stream);
    expect(await second).toBe(true);
    await r.stop(false);
  });
});

describe("chat connection", () => {
  const made: FakeSocket[] = [];
  class FakeSocket {
    static OPEN = 1;
    readyState = 1;
    sent: string[] = [];
    onopen = () => {};
    onmessage = (_: { data: string }) => {};
    onclose: ((e: { code: number }) => void) | null = null;
    constructor(public url: string) {
      made.push(this);
    }
    send = (x: string) => void this.sent.push(x);
    close = () => {};
  }
  const handlers = () => ({ onMessage: vi.fn(), onOnline: vi.fn(), onError: vi.fn(), onClosed: vi.fn() }) satisfies ChatHandlers;
  beforeEach(() => {
    made.length = 0;
    vi.stubGlobal("WebSocket", FakeSocket);
  });

  it("sends the ticket as a message, never in the address, and reconnects with a new one", async () => {
    let n = 0;
    vi.stubGlobal("fetch", async () => json(200, { ticket: `ticket-${++n}` }));
    const h = handlers();
    const chat = openChat("b1", h);
    await vi.advanceTimersByTimeAsync(0);
    made[0].onopen();
    expect(made[0].url).not.toContain("ticket-1");
    expect(made[0].sent).toEqual([JSON.stringify({ ticket: "ticket-1" })]);
    made[0].onclose?.({ code: 1006 });
    expect(h.onOnline).toHaveBeenLastCalledWith(false);
    await vi.advanceTimersByTimeAsync(1000);
    made[1].onopen();
    expect(made[1].sent[0]).toContain("ticket-2");
    chat.close();
  });
  it("names the message that was refused, and stops for good when chat is open in too many tabs", async () => {
    vi.stubGlobal("fetch", async () => json(200, { ticket: "t" }));
    const h = handlers();
    const chat = openChat("b1", h);
    expect(chat.send({ cid: "1", type: "text", text: "hello" })).toBe(false); // not connected yet
    await vi.advanceTimersByTimeAsync(0);
    made[0].onopen();
    expect(chat.send({ cid: "2", type: "text", text: "hello" })).toBe(true);
    expect(made[0].sent.at(-1)).toContain('"cid":"2"');
    made[0].onmessage({ data: JSON.stringify({ error: "too long", cid: "2" }) });
    expect(h.onError).toHaveBeenCalledWith("too long", "2");
    made[0].onclose?.({ code: 4429 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.onClosed).toHaveBeenCalledTimes(1);
    expect(made).toHaveLength(1);
  });
  it("stops asking once the server says the room is closed", async () => {
    const fetch = vi.fn(async () => json(409, { detail: "session is over" }));
    vi.stubGlobal("fetch", fetch);
    const h = handlers();
    openChat("b1", h);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.onClosed).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("the same login in two tabs", () => {
  const other = new BroadcastChannel("login"); // stands in for the copied tab
  const heard = () => new Promise((r) => setTimeout(r, 30));
  const renewed = { ...pair, refresh_token: "r2" };
  beforeEach(() => vi.useRealTimers());

  it("takes over a login the other tab renewed, and ends when the other tab logs out", async () => {
    tokens.set(pair);
    other.postMessage({ was: "r1", pair: renewed });
    await heard();
    expect(tokens.refreshToken()).toBe("r2");
    other.postMessage({ was: "r2", pair: null });
    await heard();
    expect(tokens.refreshToken()).toBeNull();
    expect(useAuth.getState().alias).toBeNull();
  });
  it("ignores news about somebody else's login", async () => {
    tokens.set(pair);
    other.postMessage({ was: "someone-else", pair: null });
    await heard();
    expect(tokens.refreshToken()).toBe("r1");
  });
  it("clears what was kept for one person when they log out", () => {
    const wipe = vi.fn();
    onLogOut(wipe);
    tokens.set(pair);
    expect(wipe).not.toHaveBeenCalled();
    tokens.clear();
    expect(wipe).toHaveBeenCalledTimes(1);
  });
});

describe("logging out", () => {
  it("forgets the login first and ends only this one on the server", async () => {
    const calls: [string, string][] = [];
    vi.stubGlobal("fetch", async (url: string, o: RequestInit) => {
      expect(tokens.refreshToken()).toBeNull();
      calls.push([url.replace(/^.*?\/auth/, "/auth"), String(o.body)]);
      return json(204, null);
    });
    tokens.set(pair);
    expect(useAuth.getState().alias).toBe("x");
    await logOut();
    expect(useAuth.getState().alias).toBeNull();
    expect(calls).toEqual([["/auth/logout", JSON.stringify({ refresh_token: "r1" })]]);
  });
  it("still logs out of this tab when there is no connection", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("offline")));
    tokens.set(pair);
    await logOut();
    expect(tokens.refreshToken()).toBeNull();
  });
});
