import { API, DEMO } from "./api";

type Kind = "render" | "script" | "promise" | "load"; // load: one of our own files did not arrive
let sent = 0;

/** Tells us that a page broke, never who saw it or what was on it: ids are cut from the address, and only the error's
 *  own name and first line of its stack are sent. */
export function reportError(kind: Kind, error: unknown): void {
  if (DEMO || import.meta.env.DEV || ++sent > 5) return;
  const e = error instanceof Error ? error : null;
  const at = e?.stack?.split("\n").find((l) => /:\d+:\d+/.test(l)) ?? "";
  const place = at.match(/([\w\-.]+:\d+:\d+)\)?$/)?.[1] ?? "";
  const body = {
    page: location.pathname.replace(/\/[^/]*[^a-z/-][^/]*/g, "/:id").slice(0, 60),
    kind,
    error: (e?.name ?? typeof error).replace(/[^A-Za-z]/g, "").slice(0, 40) || "Error",
    at: place.slice(0, 120),
  };
  void fetch(`${API}/client-errors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => undefined);
}

export function watchErrors(): void {
  addEventListener("error", (e) => reportError("script", e.error));
  addEventListener("vite:preloadError", (e) => reportError("load", (e as Event & { payload?: unknown }).payload));
  addEventListener("unhandledrejection", (e) => reportError("promise", e.reason));
}
