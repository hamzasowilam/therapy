import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { SecondCode } from "../../components/CodeStep";
import { Dialog, ErrorNotice, LoadError, Loading, Status, toast } from "../../components/feedback";
import { Button, PasswordField, TextField } from "../../components/form";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useAction, useLoad } from "../../lib/hooks";
import { toLatinDigits } from "../../lib/phone";
import type { Account as AccountInfo, EarningState, Earnings as EarningsData } from "../../lib/types";

const TONE: Record<EarningState, "ok" | "warn" | undefined> = { over: "ok", held: undefined, refunded: undefined };
export const toPiasters = (s: string): number =>
  Math.round(
    Number(
      toLatinDigits(s)
        .replace(/[٬,\s]/g, "")
        .replace("٫", "."),
    ) * 100,
  );

/** Money only moves after a password. The server remembers it for a few minutes. */
function ConfirmDialog({ amount, onClose, onConfirmed }: { amount: string; onClose: () => void; onConfirmed: () => void }) {
  const t = useT();
  const p = t.practice;
  const { busy, error, run } = useAction();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      try {
        await api("/account/confirm", { method: "POST", json: { password, ...(code ? { code } : {}) } });
      } catch (err) {
        if (err instanceof ApiError && err.detail === "code required" && code === null) return setCode("");
        throw err;
      }
      onConfirmed();
    });
  };
  return (
    <Dialog title={p.confirmTitle} onClose={onClose}>
      <form className="stack form" onSubmit={submit}>
        <p>{p.confirmBody(amount)}</p>
        <PasswordField
          label={t.common.confirmPassword}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        {code !== null && <SecondCode value={code} onChange={setCode} />}
        <ErrorNotice error={error} />
        <div className="dialog-actions">
          <Button type="submit" variant="primary" busy={busy}>
            {t.auth.verify}
          </Button>
          <Button onClick={onClose}>{t.common.cancel}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Withdraw({ available, onDone }: { available: number; onDone: () => Promise<void> }) {
  const p = useT().practice;
  const f = useFormat();
  const [amount, setAmount] = useState("");
  // The same key is reused until a request succeeds, so pressing twice or retrying can't pay out twice.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [confirming, setConfirming] = useState(false);
  const { busy, error, setError, run } = useAction();
  const piasters = toPiasters(amount);
  const request = () =>
    void run(async () => {
      try {
        await api("/therapist/me/payouts", { method: "POST", json: { amount_piasters: piasters, idempotency_key: key } });
      } catch (e) {
        if (e instanceof ApiError && e.detail === "confirm password") return setConfirming(true);
        throw e;
      }
      setKey(crypto.randomUUID());
      setAmount("");
      toast(p.requested);
      await onDone();
    });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!(piasters > 0 && piasters <= available)) return setError(p.tooMuch(f.egp(available)));
    request();
  };
  return (
    <>
      <form className="stack form" onSubmit={submit}>
        <TextField
          label={p.amount}
          inputMode="decimal"
          dir="ltr"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          disabled={!available}
        />
        <ErrorNotice error={error} />
        <div className="row">
          <Button type="submit" variant="primary" busy={busy} disabled={!available}>
            {p.withdraw}
          </Button>
          {available > 0 && (
            <Button variant="text" onClick={() => setAmount(String(available / 100))}>
              {p.all}
            </Button>
          )}
        </div>
        <p className="small soft">{p.payoutNote}</p>
      </form>
      {/* beside the form, not in it: the dialog has a form of its own */}
      {confirming && (
        <ConfirmDialog
          amount={f.egp(piasters)}
          onClose={() => setConfirming(false)}
          onConfirmed={() => {
            setConfirming(false);
            request();
          }}
        />
      )}
    </>
  );
}

export function Earnings() {
  const t = useT();
  const f = useFormat();
  const p = t.practice;
  const { data, error, reload } = useLoad(
    () =>
      Promise.all([api<EarningsData>("/therapist/me/earnings"), api<AccountInfo>("/account")]).then(([e, a]) => ({
        ...e,
        twoStep: a.second_factor,
      })),
    [],
  );
  if (error) return <LoadError error={error} retry={reload} />;
  if (!data) return <Loading blocks={2} />;
  const c = p.cols;
  const requested = data.payouts.reduce((n, x) => n + x.amount_piasters, 0);
  return (
    <div className="stack stack-wide">
      <div className="money">
        <div>
          <p>{p.balance}</p>
          <p className="balance">{f.egp(data.available_piasters)}</p>
          {requested > 0 && <p className="small soft">{p.balanceFrom(f.egp(data.available_piasters + requested), f.egp(requested))}</p>}
        </div>
        <div>
          <p>{p.held}</p>
          <p className="balance-held">{f.egp(data.held_piasters)}</p>
          <p className="small soft">{p.heldNote}</p>
        </div>
      </div>
      {data.twoStep ? (
        <Withdraw available={data.available_piasters} onDone={reload} />
      ) : (
        <section className="stack">
          <h2>{p.payoutFactor}</h2>
          <p>{p.payoutFactorBody}</p>
          <div>
            <Link className="btn btn-primary" to="/account#two-step" state={{ from: "earnings" }}>
              {p.payoutFactorCta}
            </Link>
          </div>
        </section>
      )}
      <section className="stack">
        <h2>{p.ledger}</h2>
        <p className="soft">{p.noShowRule}</p>
        {!data.sessions.length ? (
          <p>{p.ledgerNone}</p>
        ) : (
          <table className="ledger">
            <thead>
              <tr>
                <th scope="col">{c.session}</th>
                <th scope="col" className="num">
                  {c.price}
                </th>
                <th scope="col" className="num">
                  {c.fee}
                </th>
                <th scope="col" className="num">
                  {c.share}
                </th>
                <th scope="col">{c.state}</th>
              </tr>
            </thead>
            <tbody>
              {data.sessions.map((s) => (
                <tr key={s.booking_id}>
                  <th scope="row">{f.when(s.starts_at)}</th>
                  <td className="num" data-col={c.price}>
                    {f.egp(s.price_piasters)}
                  </td>
                  <td className="num" data-col={c.fee}>
                    {f.egp(s.fee_piasters)}
                  </td>
                  <td className="num" data-col={c.share}>
                    {f.egp(s.share_piasters)}
                  </td>
                  <td data-col={c.state}>
                    <span>
                      <Status tone={TONE[s.state]}>
                        {p.state[s.state]}
                        {s.state === "held" && ` ${p.freeAt(f.whenIn(s.free_at))}`}
                      </Status>
                      {(s.missed || s.cancelled_late) && (
                        <>
                          <br />
                          <span className="small soft">{s.cancelled_late ? p.cancelledLate : p.missed}</span>
                        </>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="stack">
        <h2>{p.payouts}</h2>
        {!data.payouts.length ? (
          <p>{p.payoutsNone}</p>
        ) : (
          <ul className="lines">
            {data.payouts.map((x) => (
              <li key={x.requested_at}>
                <span>{f.when(x.requested_at)}</span>
                <strong>{f.egp(x.amount_piasters)}</strong>
                <Status>{p.payoutStatus[x.status] ?? x.status}</Status>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
