import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { serverNow } from "./clock";
import { errorText } from "./errors";

/** Run one action at a time and keep its error next to where it happened. */
export function useAction() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const run = useCallback(
    async <T>(fn: () => Promise<T>): Promise<T | undefined> => {
      if (lock.current) return undefined;
      lock.current = true;
      setBusy(true);
      setError(null);
      try {
        return await fn();
      } catch (e) {
        setError(errorText(e, t));
        return undefined;
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [t],
  );
  return { busy, error, setError, run };
}

/** Load data, keep it, and reload it. A reload that fails leaves what is on screen in place. Answers that arrive out of
 *  order are ignored, unless nothing newer ever arrived. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const run = useRef({ asked: 0, shown: 0 });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    const id = ++run.current.asked;
    const fresh = () => id > run.current.shown;
    try {
      const d = await load();
      if (!fresh()) return;
      run.current.shown = id;
      setData(d);
      setError(null);
    } catch (e) {
      if (fresh()) setError(e);
    }
  }, deps);
  useEffect(() => {
    setData(null);
    setError(null);
    void reload();
    return () => {
      run.current.shown = run.current.asked; // whatever is still on its way belongs to the previous page
    };
  }, [reload]);
  return { data, error: data === null ? error : null, reload, setData };
}

/** Repeats while the tab is visible, and once more when someone comes back to it. The pause starts after the last
 *  answer, so a slow connection gets fewer requests instead of a pile of them. */
export function poll(fn: () => unknown, everyMs: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let running = false;
  const later = () => {
    clearTimeout(timer);
    if (!stopped && !document.hidden) timer = setTimeout(() => void tick(), everyMs);
  };
  const tick = async () => {
    if (running || stopped) return;
    running = true;
    try {
      await fn();
    } finally {
      running = false;
      later();
    }
  };
  const onVisible = () => (document.hidden ? clearTimeout(timer) : void tick());
  document.addEventListener("visibilitychange", onVisible);
  later();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

export function usePoll(fn: () => unknown, everyMs: number | null): void {
  const saved = useRef(fn);
  useEffect(() => {
    saved.current = fn;
  });
  useEffect(() => (everyMs === null ? undefined : poll(() => saved.current(), everyMs)), [everyMs]);
}

/** Seconds until a moment by the server's clock, updated each second. */
export function useSecondsLeft(iso: string | undefined): number {
  const left = () => (iso ? Math.max(0, Math.floor((Date.parse(iso) - serverNow()) / 1000)) : 0);
  const [, tick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(i);
  }, []);
  return left();
}

/** Text for a live region, held back for a moment: what is there when a page opens is not read out by itself. It is
 *  taken away again once it has been heard, so that nobody reading the page later meets news that is no longer true. */
export function useSaidLater(text: string, ms = 900, forMs = 8000): string {
  const [said, setSaid] = useState("");
  useEffect(() => {
    const timers = [setTimeout(() => setSaid(text), ms), setTimeout(() => setSaid(""), ms + forMs)];
    return () => timers.forEach(clearTimeout);
  }, [text, ms, forMs]);
  return said;
}

/** Names the page for people who hear the title. Never says what is being looked for, who with, or how it is going. */
export function useTitle(page?: string): void {
  const { brand } = useT();
  const title = page ? `${page} | ${brand}` : brand;
  useEffect(() => {
    document.title = title;
  }, [title]);
}

/** Moves focus to a heading when a step, a room or a list changes under someone, so nobody is left on a vanished button. */
export function useFocusOn(change: unknown): React.RefObject<HTMLHeadingElement> {
  const ref = useRef<HTMLHeadingElement>(null);
  const seen = useRef(change);
  useEffect(() => {
    if (seen.current === change) return;
    seen.current = change;
    ref.current?.focus();
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [change]);
  return ref;
}
