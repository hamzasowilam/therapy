import { useT } from "../i18n";
import { DEMO } from "../lib/api";

/** The team's address, a build setting. Left out where none was given, so check it is set before launch. */
const CONTACT: string = (import.meta.env.VITE_CONTACT ?? "") || (DEMO ? "team@sakina.example" : "");

export function Contact() {
  const c = useT().common;
  if (!CONTACT) return null;
  return (
    <p className="small">
      {c.contact}{" "}
      <a className="ltr" href={`mailto:${CONTACT}`}>
        {CONTACT}
      </a>
      . {c.contactNote}
    </p>
  );
}
