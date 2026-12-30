import { create } from "zustand";
import { api, refresh, tokens } from "./api";
import type { Role, TokenPair, Track } from "./types";

/** `offline` means we could not ask the server whether this tab is still logged in. That is not the same as logged out. */
type Auth = { ready: boolean; offline: boolean; alias: string | null; track: Track | null; role: Role | null };

/** Read from the token for display only. The server decides what each account may do. */
function roleOf(jwt: string): Role | null {
  try {
    return JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role as Role;
  } catch {
    return null;
  }
}

const NOBODY = { ready: true, offline: false, alias: null, track: null, role: null };
export const useAuth = create<Auth>(() => ({ ...NOBODY, ready: false }));

tokens.subscribe((p) => {
  const before = useAuth.getState().alias;
  if (before && before !== p?.alias) cleanUp.forEach((fn) => fn());
  useAuth.setState(p ? { ready: true, offline: false, alias: p.alias, track: p.track, role: roleOf(p.access_token) } : NOBODY);
});

const cleanUp = new Set<() => void>();
/** For anything a page keeps in memory about the person using it. It must not be there for the next one. */
export const onLogOut = (fn: () => void): void => void cleanUp.add(fn);

export const logIn = (pair: TokenPair): void => tokens.set(pair);

export async function restore(): Promise<void> {
  try {
    await refresh();
    useAuth.setState({ ready: true, offline: false });
  } catch {
    useAuth.setState({ ready: true, offline: true });
  }
}

/** Ends this login. The tab forgets it first, so the page is safe to walk away from even without a connection. */
export async function logOut(everywhere = false): Promise<void> {
  if (everywhere) await api("/auth/logout-all", { method: "POST" }); // if this fails the caller says so
  const refresh_token = tokens.refreshToken();
  tokens.clear();
  if (!everywhere && refresh_token)
    await api("/auth/logout", { method: "POST", json: { refresh_token }, auth: false }).catch(() => undefined);
}

/** Lets someone tell their devices apart without us keeping the browser's description of itself. */
export const deviceKind = (): "phone" | "computer" =>
  matchMedia("(pointer: coarse) and (max-width: 54rem)").matches ? "phone" : "computer";
