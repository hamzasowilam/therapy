import { useState } from "react";
import { Status, toast } from "../../components/feedback";
import { Button, TextField } from "../../components/form";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useAction } from "../../lib/hooks";
import type { FoundAccount } from "../../lib/types";
import { Facts, ReasonDialog } from "./shared";

/** Only an exact alias finds an account, so this can't be used to browse who has one. */
export function Accounts() {
  const t = useT();
  const a = t.admin;
  const f = useFormat();
  const [alias, setAlias] = useState("");
  const [found, setFound] = useState<FoundAccount | null>(null);
  const [asking, setAsking] = useState<"factor" | "close" | "bookings" | null>(null);
  const { busy, error, setError, run } = useAction();
  const find = (who: string) =>
    run(async () => {
      setFound(null);
      try {
        setFound(await api<FoundAccount>(`/admin/accounts?${new URLSearchParams({ alias: who })}`));
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) throw e;
        setError(a.notFound);
      }
    });
  const act = (path: string, done: string) => async (reason: string) => {
    await api(`/admin/accounts/${found!.id}/${path}`, { method: "POST", json: { reason } });
    toast(done);
    setAsking(null);
    if (path === "close") setFound(null);
    else void find(found!.alias);
  };
  return (
    <div className="stack stack-wide">
      <form
        className="stack form"
        onSubmit={(e) => {
          e.preventDefault();
          void find(alias.trim());
        }}
      >
        <h2>{a.accounts}</h2>
        <p>{a.accountsBody}</p>
        <TextField
          label={a.alias}
          value={alias}
          onChange={(e) => setAlias(e.target.value)}
          error={error}
          dir="auto"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <Button type="submit" variant="primary" busy={busy}>
          {a.find}
        </Button>
      </form>
      {found && (
        <section className="case" aria-live="polite">
          <div>
            <h3>
              <bdi>{found.alias}</bdi>
            </h3>
            {found.role !== "ADMIN" && (
              <div className="row">
                {found.second_factor && <Button onClick={() => setAsking("factor")}>{a.factorOff}</Button>}
                {found.no_booking && <Button onClick={() => setAsking("bookings")}>{a.bookingOn}</Button>}
                <Button onClick={() => setAsking("close")}>{a.closeAccount}</Button>
              </div>
            )}
          </div>
          <Facts
            rows={[
              [
                a.kind,
                `${a.roles[found.role]}, ${(found.track === "ANONYMOUS" ? t.auth.anon : t.auth.verified).toLocaleLowerCase(t.locale)}`,
              ],
              [a.created, f.when(found.created_at)],
              [t.account.factor, found.second_factor ? <Status tone="ok">{t.account.factorOn}</Status> : a.factorOffShort],
              ...(found.no_booking ? [[a.bookings, a.under18Stopped] as [string, string]] : []),
            ]}
          />
        </section>
      )}
      {asking === "factor" && (
        <ReasonDialog
          title={a.factorOffTitle(found!.alias)}
          yes={a.factorOff}
          onClose={() => setAsking(null)}
          onSend={act("second-factor-off", a.factorOffDone)}
        >
          <p>{a.factorOffBody}</p>
        </ReasonDialog>
      )}
      {asking === "bookings" && (
        <ReasonDialog
          title={a.bookingOnTitle(found!.alias)}
          yes={a.bookingOn}
          onClose={() => setAsking(null)}
          onSend={act("booking-on", a.bookingOnDone)}
        >
          <p>{a.bookingOnBody}</p>
        </ReasonDialog>
      )}
      {asking === "close" && (
        <ReasonDialog
          danger
          title={a.closeAccountTitle(found!.alias)}
          yes={a.closeAccount}
          onClose={() => setAsking(null)}
          onSend={act("close", a.closeAccountDone)}
        >
          <p>{a.closeAccountBody}</p>
        </ReasonDialog>
      )}
    </div>
  );
}
