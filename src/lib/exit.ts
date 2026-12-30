import { useEffect } from "react";
import { create } from "zustand";
import { API, DEMO, tokens } from "./api";

const AWAY = "https://www.google.com/";
const WAIT_MS = 250;

/** Set while closing the tab by accident would cost something, such as a call that is on. */
let guard: (() => void) | null = null;
/** Asks before the tab is closed, until the returned function is called. Leaving the site on purpose never asks. */
export function askBeforeClosing(): () => void {
  const warn = (e: BeforeUnloadEvent) => e.preventDefault();
  const stop = () => {
    removeEventListener("beforeunload", warn);
    if (guard === stop) guard = null;
  };
  addEventListener("beforeunload", warn);
  guard = stop;
  return stop;
}

/** Ends the login on the server too. The request outlives the page, and nobody waits for it. */
function endLogin(): void {
  const refresh_token = tokens.refreshToken();
  tokens.clear();
  if (DEMO || !refresh_token) return;
  void fetch(`${API}/auth/logout`, {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token }),
  }).catch(() => undefined);
}

/** Read by public/early.js: whoever comes back here with Back or Forward is sent away again before anything shows. */
const LEFT = "left";

/** Leave at once: blank the page, end the login, go back to where this visit began and put another website in its place,
 *  so that Back does not return here. The router counts the steps in `history.state.idx`. */
export function quickExit(): void {
  document.body.hidden = true;
  guard?.();
  endLogin();
  sessionStorage.clear();
  sessionStorage.setItem(LEFT, "1");
  const away = () => location.replace(AWAY);
  const steps = (history.state as { idx?: number } | null)?.idx ?? 0;
  if (steps < 1) return away();
  addEventListener("popstate", away, { once: true });
  setTimeout(away, WAIT_MS); // whatever happens to the steps back
  history.go(-steps);
}

const WITHIN_MS = 1500;

/** Watches for Shift pressed three times on its own. Capital letters don't count. */
export function onTripleShift(act: () => void, target: Pick<Window, "addEventListener" | "removeEventListener"> = window) {
  let presses: number[] = [];
  let alone = false;
  const down = (e: KeyboardEvent) => {
    if (e.key === "Shift") {
      if (!e.repeat) alone = true;
      return;
    }
    alone = false;
    presses = [];
  };
  const up = (e: KeyboardEvent) => {
    if (e.key !== "Shift" || !alone) return;
    const now = Date.now();
    presses = [...presses.filter((x) => now - x < WITHIN_MS), now];
    if (presses.length >= 3) act();
  };
  target.addEventListener("keydown", down);
  target.addEventListener("keyup", up);
  return () => {
    target.removeEventListener("keydown", down);
    target.removeEventListener("keyup", up);
  };
}

const OFF = "sakina.exitKey";

/** Some screen readers use Shift with a letter and pass on only the Shift, so whoever needs to can turn this off. */
export const useExitKey = create<{ on: boolean; toggle: () => void }>((set, get) => ({
  on: localStorage.getItem(OFF) !== "off",
  toggle: () => {
    const on = !get().on;
    if (on) localStorage.removeItem(OFF);
    else localStorage.setItem(OFF, "off");
    set({ on });
  },
}));

export const useQuickExitKey = (): void => {
  const on = useExitKey((s) => s.on);
  useEffect(() => (on ? onTripleShift(quickExit) : undefined), [on]);
};
