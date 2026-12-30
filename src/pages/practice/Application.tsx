import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Empty, ErrorNotice, Notice, Status, toast } from "../../components/feedback";
import { Page } from "../../components/Shell";
import { Written } from "../../components/Written";
import { Contact } from "../../components/Contact";
import { TeamMessages } from "../../components/TeamMessages";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useAction } from "../../lib/hooks";
import type { DocKind, Profile } from "../../lib/types";
import type { ReactNode } from "react";
import { Promises } from "./Promises";

const MAX_BYTES = 5_000_000;
const TYPES = ["application/pdf", "image/jpeg", "image/png"];

function Documents({ me, onChange }: { me: Profile; onChange: () => Promise<void> }) {
  const t = useT();
  const p = t.practice;
  const { busy, error, setError, run } = useAction();
  const [kind, setKind] = useState<DocKind | null>(null);
  const [names, setNames] = useState<Partial<Record<DocKind, string>>>({}); // only here: the server keeps no file names
  const upload = (k: DocKind, file: File | undefined) => {
    if (!file) return;
    setKind(k);
    if (!TYPES.includes(file.type)) return setError(t.errors.byCode["upload a PDF, JPEG or PNG"]);
    if (file.size > MAX_BYTES) return setError(t.errors.byCode["file too large"]);
    void run(async () => {
      await api(`/therapist/me/kyc/${k}`, { method: "POST", body: file });
      setNames((n) => ({ ...n, [k]: file.name }));
      toast(p.uploadOk);
      await onChange();
    });
  };
  const docs: [DocKind, string, boolean][] = [
    ["syndicate_id", p.syndicate, me.has_syndicate_doc],
    ["license", p.license, me.has_license_doc],
  ];
  return (
    <section className="stack">
      <h2>{p.docsTitle}</h2>
      <p>{p.docsBody}</p>
      <div>
        {docs.map(([k, label, has]) => {
          const action = has ? p.replace : p.choose;
          return (
            <div key={k} className="doc">
              <div>
                <p>
                  <strong>{label}</strong>
                </p>
                <Status tone={has ? "ok" : "warn"}>{has ? p.uploaded : p.missing}</Status>
                {has && names[k] && (
                  <p className="small soft doc-name">
                    <bdi>{names[k]}</bdi>
                  </p>
                )}
                {kind === k && <ErrorNotice error={error} />}
              </div>
              <label className={`btn btn-small file ${has ? "btn-secondary" : "btn-primary"} ${busy ? "is-busy" : ""}`}>
                {busy && kind === k ? p.uploading : action}
                <input
                  type="file"
                  accept={TYPES.join(",")}
                  aria-label={`${label}: ${action}`}
                  disabled={busy}
                  onChange={(e) => {
                    upload(k, e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Progress({ me }: { me: Profile }) {
  const p = useT().practice;
  const f = useFormat();
  const uploaded = me.has_syndicate_doc && me.has_license_doc;
  const reviewing = me.verification_status === "UNDER_REVIEW" && me.submitted_at;
  const step = (done: boolean, title: string, body?: string) => (
    <li className={done ? "is-done" : ""}>
      <strong>{title}</strong>
      {body && <p className="small soft">{body}</p>}
    </li>
  );
  return (
    <section className="stack">
      <h2>{p.progress}</h2>
      <ol className="timeline">
        {step(true, p.stepProfile)}
        {step(uploaded, p.stepDocs, reviewing ? p.sentOn(f.whenIn(me.submitted_at!)) : undefined)}
        {step(false, p.stepReview, p.stepReviewBody)}
        {step(false, p.stepOpen, p.stepOpenBody)}
      </ol>
    </section>
  );
}

/** What someone sees between applying and being verified: what is needed, how far it is, and when to come back. */
export function Application({ me, onChange, children }: { me: Profile; onChange: () => Promise<void>; children: ReactNode }) {
  const p = useT().practice;
  // This follows a long form on the same address, so the page has to go back to its top by itself.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, []);
  if (me.verification_status === "DECLINED")
    return (
      <Page narrow>
        <Empty page title={p.declined}>
          <Notice>
            <Written text={me.rejection_reason} />
          </Notice>
          <p>{p.declinedBody}</p>
          <Contact />
          <Link className="btn btn-secondary" to="/account">
            {p.declinedDelete}
          </Link>
        </Empty>
      </Page>
    );
  return (
    <Page>
      <div className="page-head">
        <h1 ref={heading} tabIndex={-1}>
          {p.title}
        </h1>
      </div>
      <div className="stack stack-wide">
        <TeamMessages />
        {me.verification_status === "REJECTED" && (
          <Notice tone="warn">
            <strong>{p.rejected}</strong>
            <Written text={me.rejection_reason} />
            <p>{p.rejectedBody}</p>
          </Notice>
        )}
        <div className="availability">
          <Documents me={me} onChange={onChange} />
          <Progress me={me} />
        </div>
        <details className="fold">
          <summary>{p.tabs.profile}</summary>
          {children}
        </details>
        <Promises />
        <Contact />
      </div>
    </Page>
  );
}
