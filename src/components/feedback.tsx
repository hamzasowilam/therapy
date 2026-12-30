import { Component, useEffect, useId, useRef, type FormEvent, type ReactNode } from "react";
import { create } from "zustand";
import { currentDict, useT } from "../i18n";
import { openCrisis } from "../lib/crisis";
import { errorText } from "../lib/errors";
import { quickExit, useExitKey } from "../lib/exit";
import { reportError } from "../lib/report";
import { NUMBERS } from "../lib/numbers";
import { Button } from "./form";
import { Icon } from "./Icon";

// ---- toasts: the result of something you just did ----
type Action = { label: string; run: () => void };
type Toast = { id: number; text: string; bad: boolean; action?: Action; at: number };
const useToasts = create<{ list: Toast[] }>(() => ({ list: [] }));
let nextId = 0;
const dismiss = (id: number) => useToasts.setState((s) => ({ list: s.list.filter((x) => x.id !== id) }));

/** `stay` keeps it until it is closed, for something that must not be missed. */
type ToastOptions = { bad?: boolean; action?: Action; stay?: boolean };
export function toast(text: string, { bad = false, action, stay }: ToastOptions = {}): void {
  const id = ++nextId;
  useToasts.setState((s) => ({ list: [...s.list.slice(-2), { id, text, bad, action, at: Date.now() }] }));
  if (!stay) setTimeout(() => dismiss(id), bad || action ? 9000 : 6000);
}
/** What was said about the last page goes with it. Something said while changing pages stays. */
export const leaveToasts = (): void => useToasts.setState((s) => ({ list: s.list.filter((x) => Date.now() - x.at < 1000) }));
/** Nothing about one person's visit may be left on screen for the next. */
export const clearToasts = (): void => useToasts.setState({ list: [] });

export function Toasts() {
  const t = useT();
  const list = useToasts((s) => s.list);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((x) => (
        <div key={x.id} className={`toast ${x.bad ? "toast-bad" : ""}`}>
          <span>{x.text}</span>
          {x.action && (
            <button
              type="button"
              onClick={() => {
                dismiss(x.id);
                x.action?.run();
              }}
            >
              {x.action.label}
            </button>
          )}
          <button type="button" aria-label={t.common.close} onClick={() => dismiss(x.id)}>
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ---- dialog: the native element gives focus trapping, Escape and the backdrop for free ----
type DialogProps = {
  title: string;
  onClose: () => void;
  children?: ReactNode;
  actions?: ReactNode;
  isHelp?: boolean;
  /** Stands beside the picture on a wide screen, so that a call can go on being watched. */
  aside?: boolean;
  onSubmit?: (form: HTMLFormElement) => void;
};

/** Opens on its heading, not on a button, so nobody presses the first thing by accident. The page behind cannot be
 *  reached while it is open, so the way out of the site and the way to help are repeated here. In `actions` the thing
 *  the dialog is for comes first and the way back second. They stay in view while the rest scrolls. */
export function Dialog({ title, onClose, children, actions, isHelp, aside, onSubmit }: DialogProps) {
  const t = useT();
  const keys = useExitKey((s) => s.on);
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    if (!el.open) el.showModal();
    heading.current?.focus();
    return () => {
      el.close();
      if (before?.isConnected) before.focus();
    };
  }, []);
  const body = (
    <>
      <h2 id={id} ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {children}
      {actions && <div className="dialog-actions">{actions}</div>}
    </>
  );
  return (
    <dialog
      ref={ref}
      className={`dialog ${aside ? "is-aside" : ""}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-bar">
        {/* in the same order as at the top of the page */}
        {!isHelp && (
          <button type="button" onClick={openCrisis}>
            {t.strip.help}
          </button>
        )}
        <button type="button" onClick={quickExit} aria-description={t.strip.exitHint(keys)}>
          {t.strip.exit}
        </button>
        <button type="button" className="btn btn-icon" aria-label={t.common.close} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {onSubmit ? (
        <form
          className="dialog-in stack"
          noValidate
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            onSubmit(e.currentTarget);
          }}
        >
          {body}
        </form>
      ) : (
        <div className="dialog-in stack">{body}</div>
      )}
    </dialog>
  );
}

type Tone = "ok" | "warn" | "danger";
export const Notice = ({ tone, children }: { tone?: Tone; children: ReactNode }) => (
  <div className={`notice ${tone ? `notice-${tone}` : ""}`} role={tone === "danger" ? "alert" : undefined}>
    {children}
  </div>
);
export const ErrorNotice = ({ error }: { error: string | null }) => (error ? <Notice tone="danger">{error}</Notice> : null);
export const Status = ({ tone, children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`status ${tone ? `status-${tone}` : ""}`}>{children}</span>
);

/** `page` when it is all the page has to say, so the page still has a main heading. */
export const Empty = ({ title, page, children }: { title: string; page?: boolean; children?: ReactNode }) => (
  <div className="empty">
    {page ? <h1>{title}</h1> : <h2>{title}</h2>}
    {children}
  </div>
);

export function Loading({ blocks = 3, height = "7rem" }: { blocks?: number; height?: string }) {
  const t = useT();
  return (
    <div className="stack" role="status">
      <span className="sr-only">{t.common.loading}</span>
      {Array.from({ length: blocks }, (_, i) => (
        <div key={i} className="skeleton" style={{ height }} />
      ))}
    </div>
  );
}

export function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  return (
    <Notice tone="danger">
      <p>{errorText(error, t)}</p>
      <div>
        <Button small onClick={retry}>
          {t.common.retry}
        </Button>
      </div>
    </Notice>
  );
}

/** Wraps the page only: the strip with the emergency numbers and the way out stays when a page breaks. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    reportError("render", error);
    setTimeout(() => {
      const title = document.querySelector<HTMLElement>("#main h1");
      if (title) title.tabIndex = -1;
      title?.focus();
    });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const t = currentDict();
    return (
      <main id="main" tabIndex={-1} className="wrap page page-narrow">
        <Empty page title={t.errors.crashed}>
          <p>{t.errors.crashedBody}</p>
          <Button variant="primary" onClick={() => location.reload()}>
            {t.errors.reload}
          </Button>
          <p>
            {t.errors.crashedHelp}{" "}
            <a className="ltr" href={`tel:${NUMBERS.hotline}`}>
              {NUMBERS.hotline}
            </a>
          </p>
        </Empty>
      </main>
    );
  }
}
