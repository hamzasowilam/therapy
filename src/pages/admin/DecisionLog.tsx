import { useDeferredValue, useState } from "react";
import { Link } from "react-router";
import { Empty, ErrorNotice, LoadError, Loading } from "../../components/feedback";
import { Button, Check, TextField } from "../../components/form";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useAction, useLoad } from "../../lib/hooks";
import type { LogEntry } from "../../lib/types";

const PAGE = 100;

/** Who a decision was about, with the way to their page where there is one. */
function About({ entry: x }: { entry: LogEntry }) {
  const f = useFormat();
  const rest = [x.client_alias, x.amount_piasters != null && f.egp(x.amount_piasters)].filter(Boolean) as string[];
  if (!x.therapist_name && !rest.length) return null;
  return (
    <>
      <br />
      {x.therapist_name && (
        <Link to={`/admin/therapists/${x.therapist_id}`} state={{ tab: "log" }}>
          <bdi>{x.therapist_name}</bdi>
        </Link>
      )}{" "}
      <bdi>{f.list(rest)}</bdi>
    </>
  );
}

export function DecisionLog() {
  const a = useT().admin;
  const f = useFormat();
  const [reads, setReads] = useState(false);
  const [who, setWho] = useState("");
  const [until, setUntil] = useState("");
  const asked = useDeferredValue(who.trim());
  // up to and including the day they chose, where they are
  const end = until && new Date(new Date(`${until}T00:00`).getTime() + 86_400_000).toISOString();
  const query = new URLSearchParams({ ...(reads && { reads: "true" }), ...(asked && { who: asked }), ...(end && { until: end }) });
  const { data, error, reload, setData } = useLoad(() => api<LogEntry[]>(`/admin/audit?${query}`), [query.toString()]);
  const [atEnd, setAtEnd] = useState(false);
  const more = useAction();
  const filtered = !!(asked || end);
  const earlier = () =>
    void more.run(async () => {
      const next = await api<LogEntry[]>(`/admin/audit?${query}&before=${data!.at(-1)!.id}`);
      setData([...data!, ...next]);
      setAtEnd(next.length < PAGE);
    });
  return (
    <>
      <h2>{a.log}</h2>
      <div className="admin-filters">
        <TextField label={a.logWho} hint={a.logWhoHint} type="search" value={who} onChange={(e) => setWho(e.target.value)} dir="auto" />
        <TextField label={a.logUntil} type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
      </div>
      <div className="admin-filter-check">
        <Check
          label={a.everything}
          checked={reads}
          onChange={(e) => {
            setReads(e.target.checked);
            setAtEnd(false);
          }}
        />
      </div>
      {error ? (
        <LoadError error={error} retry={reload} />
      ) : !data ? (
        <Loading />
      ) : !data.length ? (
        <Empty title={filtered ? a.noneFound : a.noneDecided} />
      ) : (
        <ul className="lines">
          {data.map((x) => (
            <li key={x.id}>
              <span>
                <strong>{a.actions[x.action] ?? x.action}</strong>
                <About entry={x} />
                {x.message && (
                  <>
                    <br />
                    <span dir="auto" className="as-written">
                      {x.message}
                    </span>
                  </>
                )}
                {x.outcome && (
                  <>
                    <br />
                    {a.results[x.outcome]}
                  </>
                )}
                {x.reason && (
                  <>
                    <br />
                    <span dir="auto">{x.reason}</span>
                  </>
                )}
              </span>
              <span className="small soft">
                <bdi>{x.by}</bdi>, {f.when(x.at)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <ErrorNotice error={more.error} />
      {!!data && data.length >= PAGE && !atEnd && (
        <Button busy={more.busy} onClick={earlier}>
          {a.more}
        </Button>
      )}
    </>
  );
}
