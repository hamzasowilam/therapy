import type { ReactNode } from "react";
import { Link } from "react-router";
import { useT } from "../i18n";
import { useFormat } from "../lib/format";
import type { Therapist } from "../lib/types";
import { professionOf, topicsOf } from "../lib/words";
import { Monogram } from "./Monogram";

type Props = { therapist: Therapist; nextSlot: string | null; level?: "h2" | "h3"; children?: ReactNode };

export function TherapistRow({ therapist: x, nextSlot, level: Heading = "h2", children }: Props) {
  const t = useT();
  const f = useFormat();
  return (
    <li className="t-row">
      <Monogram name={x.display_name} seed={x.id} />
      <div className="t-main">
        <Heading>
          <Link to={`/therapists/${x.id}`}>{x.display_name}</Link>
        </Heading>
        <p>
          {x.profession ? f.list([professionOf(t, x), t.common.years(x.years_experience)]) : t.common.yearsExperience(x.years_experience)}
        </p>
        {children ?? (
          <p className="small soft">
            {f.list(topicsOf(x.specialties).map((s) => t.specialties[s]))}
            <br />
            {t.match.speaks(f.list(x.languages.map((l) => t.languages[l])))}
          </p>
        )}
      </div>
      <div className="t-side">
        {nextSlot ? (
          <p>
            <span className="small soft">{t.directory.next}</span>
            <br />
            {f.when(nextSlot)}
          </p>
        ) : (
          <p className="soft">{t.directory.noSlots}</p>
        )}
        {/* the name is the link and covers the whole row. This only shows that it can be pressed */}
        <p className="t-go" aria-hidden="true">
          {nextSlot ? t.directory.seeTimes : t.directory.seeProfile}
        </p>
      </div>
      <p className="t-price">
        {f.egp(x.session_price_piasters)}
        <small>{t.directory.perSession}</small>
      </p>
    </li>
  );
}
