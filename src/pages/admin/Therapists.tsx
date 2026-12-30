import { useDeferredValue, type ReactNode } from "react";
import { Link } from "react-router";
import { Empty, LoadError, Loading, Status } from "../../components/feedback";
import { Check, Select, TextField } from "../../components/form";
import { Monogram } from "../../components/Monogram";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useLoad } from "../../lib/hooks";
import type { AdminTherapist, VerificationStatus } from "../../lib/types";
import { professionOf } from "../../lib/words";
import { useWaiting } from "./shared";

export const TONE = {
  VERIFIED: "ok",
  SUSPENDED: "danger",
  UNDER_REVIEW: "warn",
  REJECTED: undefined,
  DECLINED: undefined,
  PENDING: undefined,
} as const;

/** Rows that lead to one therapist's page, where every decision about them is made. */
type ListProps = { query: string; title: string; empty: string; tab: string; filters?: ReactNode };
export function TherapistList({ query, title, empty, tab, filters }: ListProps) {
  const t = useT();
  const a = t.admin;
  const f = useFormat();
  const waiting = useWaiting();
  const { data, error, reload } = useLoad(() => api<AdminTherapist[]>(`/admin/therapists?${query}`), [query]);
  return (
    <>
      <h2>{title}</h2>
      {filters}
      {error ? (
        <LoadError error={error} retry={reload} />
      ) : !data ? (
        <Loading />
      ) : !data.length ? (
        <Empty title={empty} />
      ) : (
        <ul className="s-list">
          {data.map((x) => (
            <li key={x.id} className="s-row">
              <Monogram name={x.display_name} seed={x.id} />
              <div className="s-what">
                <p>
                  <strong>
                    <bdi>{x.display_name}</bdi>
                  </strong>
                </p>
                <p>{f.list([...(x.profession ? [professionOf(t, x)] : []), t.common.yearsExperience(x.years_experience)])}</p>
                {x.verification_status === "UNDER_REVIEW" && <p className="small soft">{waiting(x.submitted_at ?? x.created_at)}</p>}
                {x.licence_until && <p className="small soft">{a.licenceUntilOn(f.dayMonthYear(x.licence_until))}</p>}
              </div>
              <Status tone={TONE[x.verification_status]}>
                {x.verification_status === "UNDER_REVIEW" && !(x.has_syndicate_doc && x.has_license_doc)
                  ? a.docMissing
                  : t.verification[x.verification_status]}
              </Status>
              <div className="row s-actions">
                <Link
                  className="btn btn-secondary btn-small"
                  to={`/admin/therapists/${x.id}`}
                  state={{ tab }}
                  aria-label={`${a.view}: ${x.display_name}`}
                >
                  {a.view}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type Filter = { status: string; name: string; /** Only licences that have ended or end within a month. */ ends: boolean };
export function AllTherapists({ filter, onChange }: { filter: Filter; onChange: (f: Filter) => void }) {
  const { status, name, ends } = filter;
  const t = useT();
  const a = t.admin;
  const looked = useDeferredValue(name.trim());
  const query = new URLSearchParams({ ...(status && { status }), ...(looked && { name: looked }), ...(ends && { licence_ends: "true" }) });
  return (
    <TherapistList
      tab="directory"
      query={query.toString()}
      title={a.directory}
      empty={a.noneFound}
      filters={
        <div className="admin-filters">
          <TextField label={a.name} type="search" value={name} onChange={(e) => onChange({ ...filter, name: e.target.value })} />
          <Select label={a.statusLabel} value={status} onChange={(e) => onChange({ ...filter, status: e.target.value })}>
            <option value="">{a.all}</option>
            {(Object.keys(t.verification) as VerificationStatus[]).map((s) => (
              <option key={s} value={s}>
                {t.verification[s]}
              </option>
            ))}
          </Select>
          <Check label={a.licencesOnly} checked={ends} onChange={(e) => onChange({ ...filter, ends: e.target.checked })} />
        </div>
      }
    />
  );
}
