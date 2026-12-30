import { Link, useSearchParams } from "react-router";
import { Empty, LoadError, Loading, Notice, toast } from "../../components/feedback";
import { Page, Tabs } from "../../components/Shell";
import { Contact } from "../../components/Contact";
import { TeamMessages } from "../../components/TeamMessages";
import { useT } from "../../i18n";
import { api, refresh } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useLoad, useTitle } from "../../lib/hooks";
import { CONSENT_VERSION, type Profile, type ProfileInput } from "../../lib/types";
import { Application } from "./Application";
import { Availability } from "./Availability";
import { Bookings } from "./Bookings";
import { Earnings } from "./Earnings";
import { ProfileForm } from "./ProfileForm";

type Tab = "sessions" | "availability" | "earnings" | "profile";

function Dashboard() {
  const t = useT();
  const p = t.practice;
  const { data: me, error, reload, setData } = useLoad(() => api<Profile>("/therapist/me"), []);
  // In the address, so that a link can lead to a tab and Back returns to it.
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab") as Tab;
  const tab = asked in p.tabs ? asked : "sessions";
  const setTab = (to: Tab) => setParams(to === "sessions" ? {} : { tab: to }, { replace: true });
  if (error)
    return (
      <Page>
        <LoadError error={error} retry={reload} />
      </Page>
    );
  if (!me)
    return (
      <Page>
        <Loading />
      </Page>
    );
  const save = async (json: ProfileInput) => {
    const now = await api<Profile>("/therapist/me", { method: "PUT", json });
    setData(now);
    const waits = now.verification_status === "VERIFIED" && now.pending_changes.length > 0;
    const price = now.verification_status === "VERIFIED" && now.session_price_egp !== me.session_price_egp;
    toast(waits ? p.savedWaits(price) : price ? p.priceNow : p.saved);
  };
  const profile = <ProfileForm profile={me} submitLabel={t.common.save} onSubmit={save} />;
  const status = me.verification_status;
  if (status !== "VERIFIED" && status !== "SUSPENDED")
    return (
      <Application me={me} onChange={reload}>
        {profile}
      </Application>
    );
  const suspended = status === "SUSPENDED";
  const panels = {
    sessions: <Bookings phone={me.on_call_phone} onAdd={() => setTab("availability")} />,
    availability: suspended ? <p>{p.suspendedBody}</p> : <Availability />,
    earnings: <Earnings />,
    profile,
  };
  return (
    <Page>
      <div className="page-head">
        <h1>{p.title}</h1>
        {suspended && (
          <Notice tone="danger">
            <strong>{p.suspended}</strong>
            <p>{p.suspendedBody}</p>
            <Contact />
          </Notice>
        )}
        <TeamMessages />
      </div>
      <Tabs label={p.title} tabs={Object.entries(p.tabs) as [Tab, string][]} value={tab} onChange={setTab} />
      <div role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`}>
        {panels[tab]}
      </div>
    </Page>
  );
}

export default function Practice() {
  const t = useT();
  const p = t.practice;
  useTitle(p.title);
  const { role, track } = useAuth();
  if (role === "THERAPIST") return <Dashboard />;
  if (role === "ADMIN")
    return (
      <Page narrow>
        <Empty page title={t.denied.title}>
          <p>{t.denied.body}</p>
        </Empty>
      </Page>
    );
  if (track !== "VERIFIED")
    return (
      <Page narrow>
        <Empty page title={p.needVerified}>
          <p>{p.needVerifiedBody}</p>
          <Link className="btn btn-primary" to="/signup?type=therapist">
            {p.createVerified}
          </Link>
        </Empty>
      </Page>
    );
  const apply = async (json: ProfileInput) => {
    await api("/account/consent", { method: "POST", json: { version: CONSENT_VERSION } }); // the same promises a client agrees to, kept from the other side
    await api<Profile>("/therapist/apply", { method: "POST", json });
    await refresh(); // the account is a therapist's from now on, and the login has to say so
  };
  return (
    <Page>
      <div className="page-head">
        <h1>{p.applyTitle}</h1>
        <p>{p.applyBody}</p>
      </div>
      <ProfileForm profile={null} submitLabel={p.submit} onSubmit={apply} />
    </Page>
  );
}
