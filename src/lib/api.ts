import { learnClock } from "./clock";
import type { TokenPair } from "./types";

export const API: string = (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
export const DEMO = import.meta.env.MODE === "demo";

export class ApiError extends Error {
  /** status 0 means the server could not be reached. */
  constructor(
    public status: number,
    public detail: string,
  ) {
    super(detail);
  }
}

export type Request = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  json?: unknown;
  body?: Blob;
  auth?: boolean;
  url?: string;
  bearer?: string;
};
type Reply = { status: number; body: unknown };
/** A request that hangs would leave a button busy and stop a page from updating. Files get longer. */
const PATIENCE_MS = { json: 30_000, file: 120_000 };

/** One place where requests leave the app. The demo build swaps the network for an in-browser server. */
async function send(path: string, r: Request, access: string | null): Promise<Reply> {
  const method = r.method ?? "GET";
  const token = r.bearer ?? (r.auth === false ? null : access);
  if (import.meta.env.MODE === "demo") {
    const { handle } = await import("../demo/server");
    return handle(method, r.url ?? path, r.json ?? r.body, token);
  }
  const asked = Date.now();
  try {
    const res = await fetch(r.url ?? `${API}${path}`, {
      method,
      headers: {
        ...(r.json !== undefined ? { "Content-Type": "application/json" } : r.body ? { "Content-Type": r.body.type } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: r.json !== undefined ? JSON.stringify(r.json) : r.body,
      signal: AbortSignal.timeout(r.body ? PATIENCE_MS.file : PATIENCE_MS.json),
    });
    learnClock(res.headers.get("Date"), asked);
    const text = res.status === 204 ? "" : await res.text();
    return { status: res.status, body: parse(text) };
  } catch {
    throw new ApiError(0, "network");
  }
}

/** An error page from something in between is not JSON, and its status says enough. */
function parse(text: string): unknown {
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return {};
  }
}

function detailOf(body: unknown): string {
  const d = (body as { detail?: unknown } | undefined)?.detail;
  if (Array.isArray(d)) return String((d[0] as { msg?: string } | undefined)?.msg ?? "invalid").replace(/^Value error, /, "");
  return typeof d === "string" ? d : "";
}

// ---- tokens: access in memory, refresh in sessionStorage, both gone when the tab closes ----
const KEY = "rt";
let access: string | null = null;
let refreshing: Promise<TokenPair | null> | null = null;
let login = 0; // goes up whenever someone logs in or out, so a late answer for the previous login is ignored
let onTokens: (pair: TokenPair | null) => void = () => {};

function keep(pair: TokenPair): void {
  access = pair.access_token;
  sessionStorage.setItem(KEY, pair.refresh_token);
  onTokens(pair);
}
function forget(): void {
  login++;
  access = null;
  refreshing = null;
  sessionStorage.removeItem(KEY);
  onTokens(null);
}

// A copied tab starts with the same login. The tabs tell each other when it is renewed or ended, so that neither is left
// with a token that no longer works, and logging out in one logs out the other. Only this website can listen.
type News = { was: string; pair: TokenPair | null };
const others = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("login");
const tell = (was: string | null, pair: TokenPair | null) => void (was && others?.postMessage({ was, pair } satisfies News));
others?.addEventListener("message", ({ data: { was, pair } }: MessageEvent<News>) => {
  if (sessionStorage.getItem(KEY) !== was) return; // a different login
  if (pair) keep(pair);
  else forget();
});

export const tokens = {
  set(pair: TokenPair): void {
    login++;
    keep(pair);
  },
  clear(): void {
    const was = sessionStorage.getItem(KEY);
    forget();
    tell(was, null);
  },
  refreshToken: (): string | null => sessionStorage.getItem(KEY),
  subscribe(fn: typeof onTokens): void {
    onTokens = fn;
  },
};

/** Refresh tokens work once, so everything that needs a new one shares a single request. Only the server saying no logs
 *  someone out. If the server cannot be reached this throws, and the login is kept. */
export function refresh(): Promise<TokenPair | null> {
  if (refreshing) return refreshing;
  const mine = login;
  const job = (async () => {
    const refresh_token = tokens.refreshToken();
    if (!refresh_token) return null;
    const { status, body } = await send("/auth/refresh", { method: "POST", json: { refresh_token }, auth: false }, null);
    if (mine !== login) return null; // logged out, or in as someone else, while we waited
    if (status === 200) {
      keep(body as TokenPair);
      tell(refresh_token, body as TokenPair);
      return body as TokenPair;
    }
    if (status !== 401) throw new ApiError(status, detailOf(body));
    tokens.clear();
    return null;
  })().finally(() => {
    if (refreshing === job) refreshing = null;
  });
  refreshing = job;
  return job;
}

export async function api<T = unknown>(path: string, r: Request = {}): Promise<T> {
  let reply = await send(path, r, access);
  const mayRefresh = r.auth !== false && !r.bearer && tokens.refreshToken() !== null;
  if (reply.status === 401 && mayRefresh && (await refresh())) reply = await send(path, r, access);
  if (reply.status >= 400) throw new ApiError(reply.status, detailOf(reply.body));
  return reply.body as T;
}
