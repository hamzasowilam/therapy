import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link, NavLink, Navigate, useLocation, useNavigate } from "react-router";
import { useLang, useT } from "../i18n";
import { logOut, restore, useAuth } from "../lib/auth";
import { openCrisis } from "../lib/crisis";
import { errorText } from "../lib/errors";
import { quickExit, useExitKey, useQuickExitKey } from "../lib/exit";
import { useTheme } from "../lib/theme";
import type { Role } from "../lib/types";
import { Contact } from "./Contact";
import { clearToasts, Empty, Loading, toast } from "./feedback";
import { Button, Select } from "./form";
import { Icon } from "./Icon";
import { Monogram } from "./Monogram";

export function Strip({ inRoom }: { inRoom: boolean }) {
  const t = useT();
  useQuickExitKey();
  const hint = t.strip.exitHint(useExitKey((s) => s.on));
  return (
    <aside className="strip" aria-label={t.strip.help}>
      <div className={inRoom ? "strip-in strip-wide" : "wrap strip-in"}>
        <button type="button" onClick={openCrisis}>
          {t.strip.help}
        </button>
        <button type="button" onClick={quickExit} title={hint} aria-description={hint}>
          {t.strip.exit}
        </button>
      </div>
    </aside>
  );
}

/** Closes when someone clicks elsewhere, presses Escape or goes to another page. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const at = e.target as Node;
      if (!menu.current?.contains(at) && !trigger.current?.contains(at)) setOpen(false);
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    addEventListener("pointerdown", outside);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("pointerdown", outside);
      removeEventListener("keydown", esc);
    };
  }, [open]);
  return { open, setOpen, menu, trigger };
}

function LanguageSwitch() {
  const { nav, errors } = useT();
  const setLang = useLang((s) => s.setLang);
  const change = () => void setLang(nav.switchTo).catch(() => toast(errors.network, { bad: true }));
  return (
    <button type="button" className="btn btn-text" lang={nav.switchTo} onClick={change}>
      {nav.switchLanguage}
    </button>
  );
}

/** A sign in the header, and words in the menu. */
function ThemeSwitch({ inMenu }: { inMenu?: boolean }) {
  const { nav } = useT();
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  const label = dark ? nav.themeLight : nav.themeDark;
  if (inMenu)
    return (
      <button type="button" onClick={toggle}>
        {label}
      </button>
    );
  return (
    <button type="button" className="btn btn-icon" aria-label={label} onClick={toggle}>
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  );
}

export function Header() {
  const t = useT();
  const { alias, role } = useAuth();
  const nav = useNavigate();
  const over = useLocation().pathname === "/";
  const { open, setOpen, menu, trigger } = useMenu();

  const leave = async (everywhere: boolean) => {
    setOpen(false);
    try {
      await logOut(everywhere);
      clearToasts();
      nav("/", { replace: true });
      toast(everywhere ? t.nav.loggedOutAll : t.nav.loggedOut, { stay: true });
    } catch (e) {
      toast(errorText(e, t), { bad: true });
    }
  };
  const own: Record<Role, [string, string][]> = {
    PATIENT: [
      ["/bookings", t.nav.sessions],
      ["/match", t.nav.match],
    ],
    THERAPIST: [["/practice", t.nav.dashboard]],
    ADMIN: [["/admin", t.nav.admin]],
  };
  const links = [
    ...[...(role ? own[role] : [["/match", t.nav.match]]), ["/therapists", t.nav.therapists]].map(([to, label]) => (
      <NavLink key={to} to={to}>
        {label}
      </NavLink>
    )),
    !alias && (
      <Link key="apply" to="/#therapists">
        {t.footer.therapists}
      </Link>
    ),
  ];

  return (
    <header className={`site-header ${over ? "is-over on-olive" : ""}`}>
      <div className="wrap header-in">
        <Link to="/" className="logo">
          {t.brand}
        </Link>
        <nav className="header-nav" aria-label={t.nav.main}>
          {links}
        </nav>
        <div className="header-end">
          <LanguageSwitch />
          <div className="header-wide row">
            <ThemeSwitch />
          </div>
          {!alias && (
            <div className="header-wide row">
              <Link className="btn btn-text" to="/login">
                {t.nav.login}
              </Link>
              <Link className="btn btn-secondary btn-small" to="/signup">
                {t.nav.signup}
              </Link>
            </div>
          )}
          <button
            ref={trigger}
            type="button"
            className={`btn menu-button ${alias ? "" : "header-narrow"}`}
            aria-expanded={open}
            aria-controls="menu"
            onClick={() => setOpen(!open)}
          >
            {alias ? (
              <>
                <Monogram name={alias} />
                <bdi className="menu-alias">{alias}</bdi>
                <span className="menu-word">{t.nav.menu}</span>
              </>
            ) : (
              <>
                <Icon name="menu" />
                {t.nav.menu}
              </>
            )}
          </button>
        </div>
        {open && (
          <div className="menu" id="menu" ref={menu}>
            {alias && (
              <p className="small soft">
                {t.nav.loggedInAs}{" "}
                <bdi>
                  <strong>{alias}</strong>
                </bdi>
              </p>
            )}
            <nav className="header-narrow menu-list" aria-label={t.nav.menu}>
              {links}
            </nav>
            <div className="menu-list">
              {alias ? (
                <>
                  {role === "PATIENT" && <Link to="/practice">{t.nav.apply}</Link>}
                  <NavLink to="/account">{t.nav.account}</NavLink>
                  <Link to="/#privacy">{t.footer.privacy}</Link>
                  <button type="button" onClick={() => void leave(false)}>
                    {t.nav.logout}
                  </button>
                  <button type="button" onClick={() => void leave(true)}>
                    {t.nav.logoutAll}
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login">{t.nav.login}</Link>
                  <Link to="/signup">{t.nav.signup}</Link>
                </>
              )}
            </div>
            <div className="header-narrow menu-list">
              <ThemeSwitch inMenu />
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

const SHORT_TASKS = ["/match", "/signup", "/login", "/recover"];

/** What the Shift key does, and the switch for it. */
function ExitKey({ children }: { children: ReactNode }) {
  const { strip } = useT();
  const { on, toggle } = useExitKey();
  return (
    <span className="keys-only">
      {on ? children : strip.keyIsOff}{" "}
      <Button variant="text" small onClick={toggle}>
        {on ? strip.keyOff : strip.keyOn}
      </Button>
    </span>
  );
}

export function Footer() {
  const t = useT();
  const { alias } = useAuth();
  const inTask = SHORT_TASKS.includes(useLocation().pathname);
  const help = (
    <Button variant="text" onClick={openCrisis}>
      {t.footer.crisis}
    </Button>
  );
  // Someone with an account has read the rest, and someone in the middle of a task has no use for it: one line for both.
  if (alias || inTask)
    return (
      <footer className="site-footer on-olive">
        <div className="wrap footer-line">
          <p className="small">
            {t.footer.notEmergency} <ExitKey>{t.strip.exitAlone}</ExitKey>
          </p>
          {help}
          <Link className="btn btn-text" to="/#privacy">
            {t.footer.privacy}
          </Link>
        </div>
      </footer>
    );
  return (
    <footer className="site-footer on-olive">
      <div className="wrap footer-in">
        <p className="footer-brand">{t.brand}</p>
        <div className="stack">
          <p>{t.footer.notEmergency}</p>
          <p>{t.footer.shared}</p>
          <p>
            {t.footer.exit} <ExitKey>{t.strip.exitKeys}</ExitKey>
          </p>
          <Contact />
        </div>
        <div className="footer-links">
          {help}
          <Link className="btn btn-text" to="/#privacy">
            {t.footer.privacy}
          </Link>
          <Link className="btn btn-text" to="/#therapists">
            {t.footer.therapists}
          </Link>
        </div>
      </div>
    </footer>
  );
}

export const Page = ({ narrow, children }: { narrow?: boolean; children: ReactNode }) => (
  <main id="main" tabIndex={-1} className={`wrap page ${narrow ? "page-narrow" : ""}`}>
    {children}
  </main>
);

export function RequireAuth({ role, children }: { role?: Role; children: ReactNode }) {
  const t = useT();
  const auth = useAuth();
  const loc = useLocation();
  if (!auth.ready)
    return (
      <Page>
        <Loading />
      </Page>
    );
  if (auth.offline && !auth.alias)
    return (
      <Page narrow>
        <Empty page title={t.errors.offlineTitle}>
          <p>{t.errors.offlineBody}</p>
          <Button variant="primary" onClick={() => void restore()}>
            {t.common.retry}
          </Button>
        </Empty>
      </Page>
    );
  if (!auth.alias) return <Navigate to="/login" state={{ from: loc.pathname + loc.search }} replace />;
  if (role && auth.role !== role)
    return (
      <Page narrow>
        <Empty page title={t.denied.title}>
          <p>{t.denied.body}</p>
          <Link className="btn btn-primary" to="/">
            {t.missing.home}
          </Link>
        </Empty>
      </Page>
    );
  return children;
}

/** One tab: its key, its name, how many things wait in it and a word on them. */
type Tab<K> = [key: K, name: string, count?: number, note?: string];
type TabsProps<K extends string> = { tabs: Tab<K>[]; value: K; onChange: (k: K) => void; label: string };

export function Tabs<K extends string>({ tabs, value, onChange, label }: TabsProps<K>) {
  const move = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const keys = tabs.map(([k]) => k);
    const forward = document.documentElement.dir === "rtl" ? -step : step;
    const next = keys[(keys.indexOf(value) + forward + keys.length) % keys.length];
    onChange(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  // More than fit on a phone: there they are one list to pick from, with nothing hidden past the edge.
  const many = tabs.length > 4;
  return (
    <>
      {many && (
        <div className="tabs-list">
          <Select label={label} value={value} onChange={(e) => onChange(e.target.value as K)}>
            {tabs.map(([k, text, n, note]) => (
              <option key={k} value={k}>
                {n ? `${text} (${n}) ${note ?? ""}` : text}
              </option>
            ))}
          </Select>
        </div>
      )}
      <div className={`tabs ${many ? "tabs-many" : ""}`} role="tablist" aria-label={label} onKeyDown={move}>
        {tabs.map(([k, text, n, note]) => (
          <button
            key={k}
            id={`tab-${k}`}
            type="button"
            role="tab"
            aria-selected={k === value}
            aria-controls="tab-panel"
            tabIndex={k === value ? 0 : -1}
            onClick={() => onChange(k)}
          >
            <span>
              {text}
              {!!n && <small>{n}</small>}
            </span>
            {note && <small className="tab-note">{note}</small>}
          </button>
        ))}
      </div>
    </>
  );
}
