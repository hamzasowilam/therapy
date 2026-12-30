import { lazy, Suspense, useEffect, useRef } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { CrisisDialog } from "./components/Crisis";
import { ErrorBoundary, leaveToasts, Loading, Toasts } from "./components/feedback";
import { Footer, Header, Page, RequireAuth, Strip } from "./components/Shell";
import { useLang, useT } from "./i18n";
import Home from "./pages/Home";
import Missing from "./pages/Missing";

// Everything past the home page is fetched when it is first needed.
const Directory = lazy(() => import("./pages/Directory"));
const Match = lazy(() => import("./pages/Match"));
const TherapistPage = lazy(() => import("./pages/TherapistPage"));
const Login = lazy(() => import("./pages/Login"));
const Signup = lazy(() => import("./pages/Signup"));
const Recover = lazy(() => import("./pages/Recover"));
const Checkout = lazy(() => import("./pages/Checkout"));
const Sessions = lazy(() => import("./pages/Sessions"));
const Room = lazy(() => import("./pages/room"));
const Practice = lazy(() => import("./pages/practice"));
const Account = lazy(() => import("./pages/Account"));
const Admin = lazy(() => import("./pages/admin"));
const TherapistReview = lazy(() => import("./pages/admin/TherapistReview"));
const DemoBar = import.meta.env.MODE === "demo" ? lazy(() => import("./demo/DemoBar")) : null;
const DemoPay = import.meta.env.MODE === "demo" ? lazy(() => import("./demo/DemoPay")) : null;

const WAIT_MS = 5000;
/** Puts focus on the page's title, once there is one: many pages show it only when their data has arrived. */
function focusHeading(): () => void {
  const main = () => document.getElementById("main");
  main()?.focus({ preventScroll: true });
  const find = (): boolean => {
    const h1 = main()?.querySelector("h1");
    if (!h1) return false;
    const at = document.activeElement;
    if (at && at !== document.body && at !== main()) return true; // they are already doing something
    h1.tabIndex = -1;
    h1.focus({ preventScroll: true });
    return true;
  };
  if (find()) return () => undefined;
  const watch = new MutationObserver(() => find() && watch.disconnect());
  watch.observe(document.getElementById("root")!, { childList: true, subtree: true });
  const giveUp = setTimeout(() => watch.disconnect(), WAIT_MS);
  return () => {
    clearTimeout(giveUp);
    watch.disconnect();
  };
}

/** On navigation: start at the top (or the #section), and move focus so screen readers announce the new page. */
function useRouteFocus(): void {
  const { pathname, hash } = useLocation();
  const first = useRef(true);
  useEffect(leaveToasts, [pathname]);
  useEffect(() => {
    if (hash) {
      const to = document.getElementById(hash.slice(1));
      to?.scrollIntoView();
      to?.focus({ preventScroll: true });
      return;
    }
    if (first.current) {
      first.current = false;
      return;
    }
    scrollTo({ top: 0, behavior: "instant" });
    return focusHeading();
  }, [pathname, hash]);
}

export default function App() {
  const t = useT();
  useRouteFocus();
  const lang = useLang((s) => s.lang);
  const inRoom = useLocation().pathname.startsWith("/session/");
  return (
    <>
      {/* by hand: a link to #main would add a step to the browser's history */}
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        {t.common.skip}
      </a>
      <Strip inRoom={inRoom} />
      {!inRoom && <Header />}
      <ErrorBoundary>
        <Suspense
          fallback={
            <Page>
              <Loading />
            </Page>
          }
        >
          {/* demo data exists in both languages, so a switch reloads it */}
          <Routes key={DemoBar ? lang : undefined}>
            <Route path="/" element={<Home />} />
            <Route path="/therapists" element={<Directory />} />
            <Route path="/therapists/:id" element={<TherapistPage />} />
            <Route path="/match" element={<Match />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/recover" element={<Recover />} />
            <Route
              path="/checkout/:id"
              element={
                <RequireAuth role="PATIENT">
                  <Checkout />
                </RequireAuth>
              }
            />
            <Route
              path="/bookings"
              element={
                <RequireAuth role="PATIENT">
                  <Sessions />
                </RequireAuth>
              }
            />
            <Route
              path="/session/:id"
              element={
                <RequireAuth>
                  <Room />
                </RequireAuth>
              }
            />
            <Route
              path="/practice"
              element={
                <RequireAuth>
                  <Practice />
                </RequireAuth>
              }
            />
            <Route
              path="/account"
              element={
                <RequireAuth>
                  <Account />
                </RequireAuth>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireAuth role="ADMIN">
                  <Admin />
                </RequireAuth>
              }
            />
            <Route
              path="/admin/therapists/:id"
              element={
                <RequireAuth role="ADMIN">
                  <TherapistReview />
                </RequireAuth>
              }
            />
            {DemoPay && <Route path="/demo-pay" element={<DemoPay />} />}
            {/* addresses used by the previous version */}
            <Route path="/quiz" element={<Navigate to="/match" replace />} />
            <Route path="/therapist" element={<Navigate to="/practice" replace />} />
            <Route path="/signup/verified" element={<Navigate to="/signup?type=verified" replace />} />
            <Route path="*" element={<Missing />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
      {!inRoom && <Footer />}
      <Toasts />
      <CrisisDialog />
      {DemoBar && (
        <Suspense>
          <DemoBar />
        </Suspense>
      )}
    </>
  );
}
