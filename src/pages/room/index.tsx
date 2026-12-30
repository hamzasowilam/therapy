import { useState } from "react";
import { Link, useParams } from "react-router";
import { Empty, LoadError, Loading } from "../../components/feedback";
import { Page } from "../../components/Shell";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useLoad, useTitle } from "../../lib/hooks";
import type { Booking, PracticeBooking, Profile } from "../../lib/types";
import { Lobby } from "./Lobby";
import { Stage } from "./Stage";
import { asClient, asTherapist, homeOf, type Info, type Start } from "./types";

export default function Room() {
  const r = useT().room;
  useTitle(r.title);
  const { id = "" } = useParams();
  const role = useAuth((s) => s.role);
  const [start, setStart] = useState<Start | null>(null);
  const { data, error, reload } = useLoad<Info>(async () => {
    if (role !== "THERAPIST") return asClient(await api<Booking>(`/bookings/${id}`));
    const [mine, me] = await Promise.all([
      api<PracticeBooking>(`/therapist/me/bookings/${id}`),
      api<Profile>("/therapist/me").catch(() => null), // the session matters more than the number on it
    ]);
    return asTherapist(mine, me?.on_call_phone);
  }, [id, role]);
  if (error)
    return (
      <Page narrow>
        <LoadError error={error} retry={reload} />
      </Page>
    );
  if (!data)
    return (
      <Page narrow>
        <Loading />
      </Page>
    );
  if (!data.can_join && !start)
    return (
      <Page narrow>
        <Empty page title={r.notOpenTitle}>
          <p>{r.notOpenBody}</p>
          <Link className="btn btn-primary" to={homeOf(data)}>
            {r.back}
          </Link>
        </Empty>
      </Page>
    );
  return (
    <div className="room">{start ? <Stage info={data} start={start} onExtended={reload} /> : <Lobby info={data} onJoin={setStart} />}</div>
  );
}
