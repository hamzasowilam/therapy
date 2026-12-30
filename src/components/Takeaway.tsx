import { useState } from "react";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { useFormat } from "../lib/format";
import { useAction } from "../lib/hooks";
import type { Booking } from "../lib/types";
import { Dialog, ErrorNotice, toast } from "./feedback";
import { Button } from "./form";

/** What a therapist left for their client: a plan or an exercise. It stays until the client deletes it. */
export function Takeaway({ booking: b, onGone }: { booking: Booking; onGone: () => void }) {
  const t = useT();
  const s = t.sessions;
  const f = useFormat();
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  if (!b.takeaway) return null;
  const remove = () =>
    void run(async () => {
      await api(`/bookings/${b.id}/takeaway`, { method: "DELETE" });
      setAsking(false);
      toast(s.takeawayGone);
      onGone();
    });
  return (
    <details className="takeaway">
      <summary>{s.takeaway}</summary>
      {b.takeaway_at && <p className="small soft">{f.whenIn(b.takeaway_at)}</p>}
      <p dir="auto" className="as-written">
        {b.takeaway}
      </p>
      <Button small variant="text" onClick={() => setAsking(true)}>
        {s.takeawayRemove}
      </Button>
      {asking && (
        <Dialog
          title={s.takeawayRemoveTitle}
          onClose={() => setAsking(false)}
          actions={
            <>
              <Button variant="danger" busy={busy} onClick={remove}>
                {s.takeawayRemove}
              </Button>
              <Button onClick={() => setAsking(false)}>{t.common.cancel}</Button>
            </>
          }
        >
          <p>{s.takeawayRemoveBody}</p>
          <ErrorNotice error={error} />
        </Dialog>
      )}
    </details>
  );
}
