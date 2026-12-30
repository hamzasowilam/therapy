import { useLocation } from "react-router";
import { useT } from "../i18n";
import { useAuth } from "../lib/auth";
import { closeCrisis, useCrisis } from "../lib/crisis";
import { NUMBERS } from "../lib/numbers";
import { Dialog, Notice } from "./feedback";
import { Button } from "./form";

export function CallLine({ label, note, number, first }: { label: string; note?: string; number: string; first?: boolean }) {
  return (
    <a className={`crisis-line ${first ? "is-first" : ""}`} href={`tel:${number}`}>
      <span>
        {label}
        {note && (
          <>
            <br />
            <span className="small">{note}</span>
          </>
        )}
      </span>
      <b className="ltr">{number}</b>
    </a>
  );
}

/** Shown only in this browser. Nothing about it is stored, sent or logged. */
export function CrisisDialog() {
  const t = useT();
  const c = t.crisis;
  const inRoom = useLocation().pathname.startsWith("/session/");
  const role = useAuth((s) => s.role);
  if (!useCrisis((s) => s.open)) return null;
  return (
    <Dialog isHelp title={c.title} onClose={closeCrisis} actions={<Button onClick={closeCrisis}>{t.common.close}</Button>}>
      {inRoom && role === "THERAPIST" && <Notice>{c.forClient}</Notice>}
      <p>{c.body}</p>
      {inRoom && role === "PATIENT" && <p>{c.inRoom}</p>}
      <div>
        <CallLine first label={c.hotline} note={c.hotlineNote} number={NUMBERS.hotline} />
        <CallLine label={c.emergency} number={NUMBERS.ambulance} />
      </div>
      <p>{c.already}</p>
      <p>{c.danger123}</p>
      <p>{c.passes}</p>
      <div>
        <h3>{c.danger}</h3>
        <CallLine label={c.police} number={NUMBERS.police} />
        <CallLine label={c.women} note={c.womenNote} number={NUMBERS.women} />
      </div>
      <CallLine label={c.child} note={c.childNote} number={NUMBERS.child} />
      <p>{c.other}</p>
      <p className="small soft">
        {c.privacy} {c.cost}
      </p>
    </Dialog>
  );
}
