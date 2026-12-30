import { useT } from "../i18n";
import { api } from "../lib/api";
import { useFormat } from "../lib/format";
import { useAction } from "../lib/hooks";
import type { Booking } from "../lib/types";
import { Dialog, ErrorNotice, toast } from "./feedback";
import { Button } from "./form";

/** Before an unpaid time is given up. Someone else can take it at once, so it cannot be undone. */
export function ReleaseDialog({ booking: b, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: () => void }) {
  const c = useT().checkout;
  const f = useFormat();
  const { busy, error, run } = useAction();
  const release = () =>
    void run(async () => {
      await api(`/bookings/${b.id}/cancel`, { method: "POST" });
      toast(c.released);
      onDone();
    });
  return (
    <Dialog
      title={c.releaseTitle}
      onClose={onClose}
      actions={
        <>
          <Button variant="danger" busy={busy} onClick={release}>
            {c.release}
          </Button>
          <Button onClick={onClose}>{c.releaseKeep}</Button>
        </>
      }
    >
      <p>
        <strong>{b.therapist_name}</strong>
        <br />
        {f.when(b.starts_at)}
      </p>
      <p>{c.releaseBody}</p>
      <ErrorNotice error={error} />
    </Dialog>
  );
}
