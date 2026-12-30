import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ErrorNotice, LoadError, Loading, Notice } from "../components/feedback";
import { Button, Check, focusInvalid, TextField } from "../components/form";
import { ReleaseDialog } from "../components/ReleaseDialog";
import { Page } from "../components/Shell";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { onLogOut } from "../lib/auth";
import { clock, useFormat } from "../lib/format";
import { useAction, useFocusOn, useLoad, useSaidLater, useSecondsLeft, useTitle } from "../lib/hooks";
import { cleanPhone, isEgyptianMobile } from "../lib/phone";
import { CONSENT_VERSION, type Account, type Booking } from "../lib/types";
import { refundable } from "./TherapistPage";

/** Which booking is being paid for, so the sessions page can follow it after the payment provider sends people back. */
export const PAYING = "paying";

function Order({ booking: b, left }: { booking: Booking; left: number }) {
  const t = useT();
  const f = useFormat();
  const c = t.checkout;
  const news = left > 120 ? c.heldSaid(`${b.therapist_name}, ${f.whenIn(b.starts_at)}`) : c.twoLeft;
  const said = useSaidLater(news);
  return (
    <aside className="order on-olive stack" aria-label={c.summary}>
      <p className="order-when">
        {f.day(b.starts_at)}
        <br />
        {f.time(b.starts_at)}
      </p>
      <dl>
        <div>
          <dt>{c.with}</dt>
          <dd>{b.therapist_name}</dd>
        </div>
        <div>
          <dt>{t.common.total}</dt>
          <dd>
            <strong>{f.egp(b.price_piasters)}</strong>
          </dd>
        </div>
      </dl>
      <div className="hold">
        <span role="timer" aria-label={c.held}>
          {c.heldFor(clock(left))}
        </span>
        <progress max={600} value={left} aria-hidden="true" />
        <span className="sr-only" role="status">
          {said}
        </span>
      </div>
    </aside>
  );
}

/** Until this page is on its way out, or was brought back from the payment page with Back, exactly as it was left. */
const untilGone = (): Promise<void> =>
  new Promise((done) => {
    addEventListener("pageshow", () => done(), { once: true });
    setTimeout(done, 20_000);
  });

const FIRST = 5;
/** Read and agreed to once, before the first payment. */
function Consent({ agreed, onChange, missing }: { agreed: boolean; onChange: (v: boolean) => void; missing: boolean }) {
  const c = useT().checkout;
  return (
    <section className="consent" aria-labelledby="consent">
      <h2 id="consent">{c.consentTitle}</h2>
      <ul>
        {c.consent.slice(0, FIRST).map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <details className="fold">
        <summary>{c.consentMore}</summary>
        <ul>
          {c.consent.slice(FIRST).map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </details>
      <Check
        label={<strong>{c.agree}</strong>}
        checked={agreed}
        onChange={(e) => onChange(e.target.checked)}
        error={missing ? c.agreeBad : null}
      />
    </section>
  );
}

const NOBODY = { first_name: "", last_name: "", phone_number: "" };
/** Kept in this page's memory only, for a second try when a payment fails while the clock is running. */
let payer = NOBODY;
const forgetPayer = () => void (payer = NOBODY);
onLogOut(forgetPayer);

function PayForm({ booking: b, left, needsConsent }: { booking: Booking; left: number; needsConsent: boolean }) {
  const t = useT();
  const f = useFormat();
  const c = t.checkout;
  const nav = useNavigate();
  const pay = useAction();
  const [releasing, setReleasing] = useState(false);
  const [tried, setTried] = useState(false);
  const [agreed, setAgreed] = useState(!needsConsent);
  const [v, setV] = useState(payer);
  const phoneOk = isEgyptianMobile(v.phone_number);
  const missing = (k: "first_name" | "last_name") => tried && !v[k].trim();
  const incomplete = !agreed || !v.first_name.trim() || !v.last_name.trim() || !phoneOk;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    if (incomplete) return focusInvalid(e.currentTarget);
    void pay.run(async () => {
      if (needsConsent) await api("/account/consent", { method: "POST", json: { version: CONSENT_VERSION } });
      const ticket = await api<{ ticket: string; vault_checkout_url: string }>(`/bookings/${b.id}/checkout-ticket`, { method: "POST" });
      // Billing details go straight to the payment vault, a separate service. The core API never receives them.
      const json = { first_name: v.first_name.trim(), last_name: v.last_name.trim(), phone_number: cleanPhone(v.phone_number) };
      const { checkout_url } = await api<{ checkout_url: string }>("", {
        url: ticket.vault_checkout_url,
        bearer: ticket.ticket,
        method: "POST",
        json,
      });
      payer = v;
      sessionStorage.setItem(PAYING, b.id);
      if (checkout_url.startsWith("/")) nav(checkout_url);
      else location.assign(checkout_url);
      await untilGone();
    });
  };
  const released = () => {
    forgetPayer();
    nav(`/therapists/${b.therapist_id}`, { replace: true });
  };
  const phoneBad = tried && !phoneOk;
  return (
    <form className="stack form" noValidate onSubmit={submit}>
      {refundable(b.starts_at) ? <p>{c.refund}</p> : <Notice tone="warn">{c.late}</Notice>}
      {needsConsent && <Consent agreed={agreed} onChange={setAgreed} missing={tried && !agreed} />}
      <h2>{c.billing}</h2>
      <TextField
        label={c.firstName}
        value={v.first_name}
        onChange={(e) => setV({ ...v, first_name: e.target.value })}
        error={missing("first_name") ? t.errors.required : null}
        autoComplete="cc-given-name"
        maxLength={50}
        required
      />
      <TextField
        label={c.lastName}
        value={v.last_name}
        onChange={(e) => setV({ ...v, last_name: e.target.value })}
        error={missing("last_name") ? t.errors.required : null}
        autoComplete="cc-family-name"
        maxLength={50}
        required
      />
      <TextField
        label={c.mobile}
        hint={phoneBad ? c.mobileWhy : `${c.mobileExample} ${c.mobileWhy}`}
        value={v.phone_number}
        onChange={(e) => setV({ ...v, phone_number: e.target.value })}
        error={phoneBad ? t.errors.byCode["invalid Egyptian mobile number"] : null}
        type="tel"
        autoComplete="tel"
        dir="ltr"
        required
      />
      <div className="stack small">
        <p>{c.privacy}</p>
        <p>{c.statement}</p>
      </div>
      <ErrorNotice error={pay.error} />
      <Button type="submit" variant="primary" busy={pay.busy} busyLabel={c.starting}>
        {c.pay(f.egp(b.price_piasters))}
      </Button>
      {/* on a phone the summary with the clock is out of sight by now */}
      <p className="small held-again">{c.heldFor(clock(left))}</p>
      <p className="release">
        <Button small variant="text" onClick={() => setReleasing(true)}>
          {c.release}
        </Button>
      </p>
      {releasing && <ReleaseDialog booking={b} onClose={() => setReleasing(false)} onDone={released} />}
    </form>
  );
}

export default function Checkout() {
  const t = useT();
  const c = t.checkout;
  useTitle(c.title);
  const { id } = useParams();
  const { data, error, reload } = useLoad(async () => {
    const [booking, account] = await Promise.all([api<Booking>(`/bookings/${id}`), api<Account>("/account")]);
    return { booking, account };
  }, [id]);
  const left = useSecondsLeft(data?.booking.lock_expires_at);
  const b = data?.booking;
  const state = !b
    ? "loading"
    : ["PAID_ESCROW", "IN_PROGRESS", "COMPLETED"].includes(b.status)
      ? "paid"
      : b.status !== "LOCKED" || left <= 0
        ? "ended"
        : "open";
  // When the hold runs out under someone, the form goes away: take them to the sentence that says so.
  const heading = useFocusOn(state);

  if (error)
    return (
      <Page narrow>
        <LoadError error={error} retry={reload} />
      </Page>
    );
  if (!b)
    return (
      <Page>
        <Loading blocks={2} />
      </Page>
    );
  if (state !== "open")
    return (
      <Page narrow>
        <div className="empty">
          <h1 ref={heading} tabIndex={-1} className="no-ring">
            {state === "paid" ? c.paidTitle : c.endedTitle}
          </h1>
          {state === "paid" ? (
            <Link className="btn btn-primary" to="/bookings">
              {c.toSessions}
            </Link>
          ) : (
            <>
              <p>{c.endedBody}</p>
              <Link className="btn btn-primary" to={`/therapists/${b.therapist_id}`}>
                {c.again}
              </Link>
            </>
          )}
        </div>
      </Page>
    );
  return (
    <Page>
      <div className="page-head">
        <h1>{c.title}</h1>
      </div>
      <div className="checkout">
        <PayForm booking={b} left={left} needsConsent={!data.account.consented} />
        <Order booking={b} left={left} />
      </div>
    </Page>
  );
}
