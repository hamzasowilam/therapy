import { NUMBERS } from "../../lib/numbers";
import { useT } from "../../i18n";

/** The same words a client agrees to before the first session, and the steps for an emergency. Therapists read them
 *  before they apply, and can come back to them at any time. */
export function PromisesText() {
  const t = useT();
  return (
    <div className="stack">
      <p>{t.practice.promisesTo}</p>
      <ul className="bullets">
        {t.checkout.consent.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <h3>{t.room.startTitle}</h3>
      <ul className="bullets">
        {t.room.startSteps.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <h3>{t.room.urgentIf}</h3>
      <ol className="plain-steps">
        {t.room.urgentSteps.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
      <p>{t.room.urgentMinor(NUMBERS.child)}</p>
    </div>
  );
}

export const Promises = () => (
  <details className="fold">
    <summary>{useT().practice.promises}</summary>
    <PromisesText />
  </details>
);
