import { useRef } from "react";
import { Link, useSearchParams } from "react-router";
import { Empty, LoadError, Loading } from "../../components/feedback";
import { Page, Tabs } from "../../components/Shell";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useLoad, usePoll, useTitle } from "../../lib/hooks";
import type { Overview, QueueName } from "../../lib/types";
import { Payments, Refunds, Replies, SafetyReports } from "./Cases";
import { Accounts } from "./Accounts";
import { DecisionLog } from "./DecisionLog";
import { AllTherapists, TherapistList } from "./Therapists";

const QUEUES: QueueName[] = ["safety", "replies", "refunds", "applications", "changes", "payments"];
type Tab = QueueName | "directory" | "accounts" | "log";
const isQueue = (x: Tab): x is QueueName => (QUEUES as Tab[]).includes(x);

export default function Admin() {
  const t = useT();
  const a = t.admin;
  useTitle(a.title);
  // The tab and the filter live in the address, so coming back from a therapist's page returns to the same list.
  const [params, setParams] = useSearchParams();
  const { data, error, reload } = useLoad(() => api<Overview>("/admin/overview"), []);
  usePoll(reload, 60_000);
  const start = useRef<Tab | null>(null);
  const f = useFormat();
  if (error instanceof ApiError && error.detail === "second factor required")
    return (
      <Page narrow>
        <Empty page title={a.factorTitle}>
          <p>{a.factorBody}</p>
          <Link className="btn btn-primary" to="/account">
            {a.factorCta}
          </Link>
        </Empty>
      </Page>
    );
  if (error)
    return (
      <Page>
        <LoadError error={error} retry={reload} />
      </Page>
    );
  if (!data)
    return (
      <Page>
        <Loading />
      </Page>
    );

  const age = (since: string) => a.hours(Math.floor((Date.now() - Date.parse(since)) / 3_600_000));
  const all: Tab[] = [...QUEUES, "directory", "accounts", "log"];
  // Without a choice, start with the first queue that has something in it, and stay there once it is empty.
  start.current ??= QUEUES.find((q) => data[q].count > 0) ?? "safety";
  const tab = all.find((x) => x === params.get("tab")) ?? start.current;
  const waiting = QUEUES.filter((q) => data[q].count > 0).map((q) => `${a.queues[q]} (${data[q].count})`);
  const queue = {
    decided: params.has("decided"),
    onShow: (d: boolean) => setParams(d ? { tab, decided: "1" } : { tab }, { replace: true }),
    onChange: () => void reload(),
  };
  const name = (x: Tab) => (isQueue(x) ? a.queues[x] : a[x]);
  const panels: Record<Tab, () => React.ReactNode> = {
    safety: () => <SafetyReports {...queue} />,
    replies: () => <Replies {...queue} />,
    refunds: () => <Refunds {...queue} />,
    payments: () => <Payments {...queue} />,
    applications: () => <TherapistList tab="applications" query="status=UNDER_REVIEW" title={a.queues.applications} empty={a.none} />,
    changes: () => <TherapistList tab="changes" query="status=VERIFIED&changes=true" title={a.queues.changes} empty={a.none} />,
    directory: () => (
      <AllTherapists
        filter={{ status: params.get("status") ?? "", name: params.get("name") ?? "", ends: params.has("ends") }}
        onChange={(p) =>
          setParams(
            { tab, ...(p.status && { status: p.status }), ...(p.name && { name: p.name }), ...(p.ends && { ends: "1" }) },
            { replace: true },
          )
        }
      />
    ),
    accounts: () => <Accounts />,
    log: () => <DecisionLog />,
  };
  return (
    <Page>
      <div className="page-head is-tight">
        <h1>{a.title}</h1>
        {data.licences.count > 0 && (
          <p>
            <Link to="/admin?tab=directory&ends=1">{a.licencesEnd(data.licences.count)}</Link>
          </p>
        )}
      </div>
      <p className="queue-line small">{waiting.length ? `${a.open}: ${f.list(waiting)}` : a.none}</p>
      <div className="queue-tabs">
        <Tabs
          label={a.listLabel}
          value={tab}
          onChange={(next) => setParams({ tab: next }, { replace: true })}
          tabs={all.map((x) => {
            const q = isQueue(x) ? data[x] : null;
            return [x, name(x), q?.count, q?.oldest ? a.oldest(age(q.oldest)) : undefined];
          })}
        />
      </div>
      <div role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`}>
        {panels[tab]()}
      </div>
    </Page>
  );
}
