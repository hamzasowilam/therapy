import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { CallLine } from "../../components/Crisis";
import { Dialog, Status } from "../../components/feedback";
import { Button } from "../../components/form";
import { Icon, type IconName } from "../../components/Icon";
import { Monogram } from "../../components/Monogram";
import { useT } from "../../i18n";
import { useAuth } from "../../lib/auth";
import { serverNow } from "../../lib/clock";
import { askBeforeClosing } from "../../lib/exit";
import { clock, useFormat } from "../../lib/format";
import { useSecondsLeft } from "../../lib/hooks";
import { ChatPanel } from "./ChatPanel";
import { homeOf, isExtended, type Info, type Start } from "./types";
import { UrgentDialog } from "./UrgentDialog";
import { useCall, useChat } from "./useSession";

const WAIT_MS = 15 * 60_000; // as long as the server asks a therapist to wait

/** One line that is read out. It is emptied first, so that the same words twice are heard twice. */
function useSpoken(): [string, (text: string, after?: number) => void] {
  const [said, setSaid] = useState("");
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = useCallback((text: string, after = 80) => {
    setSaid("");
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaid(text), after);
  }, []);
  return [said, say];
}

/** For someone who joined with chat only, so that a slip of the thumb is not heard by whoever is near them. Each of the
 *  two is asked about once. */
function useAskFirst(quiet: boolean) {
  const [asking, setAsking] = useState<{ what: "mic" | "sound"; go: () => void } | null>(null);
  const agreed = useRef({ mic: !quiet, sound: !quiet });
  const before = (what: "mic" | "sound", isOn: boolean, go: () => void) => () => {
    if (isOn || agreed.current[what]) return go();
    setAsking({ what, go });
  };
  const answer = (yes: boolean) => {
    if (yes && asking) {
      agreed.current[asking.what] = true;
      asking.go();
    }
    setAsking(null);
  };
  return { asking: asking?.what, before, answer };
}

/** What has just changed, in words, for people who are listening rather than looking. Who is there and how much time is
    left have a line of their own, so that a message arriving at the same moment never talks over them. */
function useAnnouncements(info: Info, peer: boolean, mic: boolean, minutes: number, unread: number) {
  const r = useT().room;
  const [session, announce] = useSpoken();
  const [mail, announceMail] = useSpoken();
  const before = useRef({ peer, minutes, unread });
  const micNow = useRef(mic);
  useEffect(() => {
    micNow.current = mic;
  }, [mic]);
  // on arrival, once the heading has been read and the call has had time to start
  useEffect(() => {
    const arrived = setTimeout(() => {
      const who = before.current.peer ? r.joined(info.other) : r.waitingFor(info.other);
      announce(`${who}. ${r.micIs(micNow.current)}`);
    }, 1500);
    return () => clearTimeout(arrived);
  }, [announce, info.other, r]);
  useEffect(() => {
    const was = before.current;
    before.current = { peer, minutes, unread };
    if (peer !== was.peer) announce(peer ? r.joined(info.other) : r.left(info.other));
    else if (minutes !== was.minutes && (minutes === 5 || minutes === 1)) announce(r.minutesLeft(minutes));
    else if (minutes !== was.minutes && minutes === 0) announce(r.over);
    if (unread > was.unread) announceMail(r.unread(unread));
  }, [peer, minutes, unread, info.other, r, announce, announceMail]);
  return { session, mail };
}

type SwitchProps = { icon: IconName; label: string; on: boolean; disabled?: boolean; onClick: () => void };
function Switch({ icon, label, on, disabled, onClick }: SwitchProps) {
  return (
    <button type="button" className="ctl" aria-pressed={on} disabled={disabled} onClick={onClick}>
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}

export function Stage({ info, start, onExtended }: { info: Info; start: Start; onExtended: () => void }) {
  const t = useT();
  const f = useFormat();
  const r = t.room;
  const nav = useNavigate();
  const alias = useAuth((s) => s.alias);
  const call = useCall(info.id, start);
  const { messages, pending, online, send } = useChat(info.id);
  const first = useAskFirst(!start.sound);
  const [leaving, setLeaving] = useState(false);
  const [urgent, setUrgent] = useState(false);
  const [told, setTold] = useState(false);
  const [chatOpen, setChatOpen] = useState(() => !start.sound || matchMedia("(min-width: 60rem)").matches);
  const [read, setRead] = useState(0);
  // An urgent concern keeps the room open for longer, and the clock follows for both of them.
  const extended = isExtended(info);
  const end = extended ? info.closes_at : info.ends_at;
  const left = useSecondsLeft(end);
  const incoming = messages.filter((m) => m.from !== info.me).length;
  const helped = messages.some((m) => m.t === "help");
  useEffect(() => {
    if (!helped) return;
    setChatOpen(true); // the numbers are in there
    onExtended();
  }, [helped, onExtended]);
  useEffect(() => {
    if (chatOpen) setRead(incoming);
  }, [chatOpen, incoming]);
  const said = useAnnouncements(info, call.peer, call.mic, Math.ceil(left / 60), chatOpen ? 0 : incoming - read);

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const { state, peer, peerVideo } = call;
  const [met, setMet] = useState(false); // they were here, so what is said to someone still waiting no longer holds
  if (peer && !met) setMet(true);
  // Closing the tab by accident would drop out of a paid session.
  useEffect(() => (state === "connected" ? askBeforeClosing() : undefined), [state]);

  const live = state === "connected" || state === "reconnecting";
  const trouble: Partial<Record<typeof state, ReactNode>> = {
    failed: r.callFailed,
    ended: r.callEnded,
    reconnecting: r.reconnecting,
    connecting: r.joining,
  };
  const waiting = (
    <>
      <strong>{met ? r.leftFor(info.other) : r.waitingFor(info.other)}</strong>
      <span className="small">
        {info.me === "patient"
          ? met
            ? r.leftClient
            : r.waitingClient
          : met
            ? r.leftTherapist
            : r.waitingTherapist(f.time(new Date(Date.parse(info.starts_at) + WAIT_MS).toISOString()))}
      </span>
    </>
  );
  return (
    <main id="main" tabIndex={-1} className={`stage ${chatOpen ? "stage-chat" : ""}`}>
      <div className="stage-top">
        <h1 ref={heading} tabIndex={-1} className="no-ring">
          <bdi>{info.other}</bdi>
        </h1>
        {/* on a phone the chat covers the picture, so whether anyone is there is said here */}
        <div className="stage-peer">
          <Status tone={peer ? "ok" : undefined}>{peer ? r.here : r.notHere}</Status>
        </div>
        <p className="small">{r.private}</p>
        <p className="stage-time">
          <span role="timer">{left > 0 ? r.remaining(clock(left)) : `${r.over}. ${r.closesAt(f.time(info.closes_at))}`}</span>
        </p>
        {extended && (
          <p className="stage-extended">
            {r.openUntil(f.time(info.closes_at))}
            {info.on_call_phone && (
              <>
                {" "}
                {r.onCall}:{" "}
                <a className="ltr" href={`tel:${info.on_call_phone}`}>
                  {info.on_call_phone}
                </a>
              </>
            )}
          </p>
        )}
        <p className="sr-only" role="status">
          {said.session}
        </p>
        <p className="sr-only" role="status">
          {said.mail}
        </p>
      </div>
      <div className="tiles">
        <div className="tile">
          {peerVideo ? (
            <video key="peer" ref={(el) => void (el && peerVideo(el))} autoPlay playsInline aria-label={info.other} />
          ) : (
            <Monogram name={info.other} seed={info.tone} className={peer ? "" : "is-away"} />
          )}
          <div className={`tile-label ${trouble[state] || peer ? "" : "tile-wait"}`}>
            {trouble[state] ?? (peer ? info.other : waiting)}
            {(state === "failed" || state === "ended") && (
              <Button small variant="primary" onClick={call.retry}>
                {r.retryCall}
              </Button>
            )}
          </div>
        </div>
        <div className="tile tile-me">
          <video ref={call.preview} hidden={!call.camera} autoPlay playsInline muted aria-label={r.you} />
          {!call.camera && <Monogram name={alias ?? r.you} />}
          <span className="tile-label small">
            {r.you}
            {!call.mic && <Icon name="micOff" size={14} />}
          </span>
        </div>
      </div>
      <div className="controls">
        <Switch
          icon={call.mic ? "mic" : "micOff"}
          label={r.mic}
          on={call.mic}
          disabled={!live}
          onClick={first.before("mic", call.mic, () => void call.toggleMic())}
        />
        <Switch
          icon={call.camera ? "camera" : "cameraOff"}
          label={r.camera}
          on={call.camera}
          disabled={!live}
          onClick={() => void call.toggleCamera()}
        />
        <Switch
          icon={call.sound ? "sound" : "soundOff"}
          label={r.sound}
          on={call.sound}
          onClick={first.before("sound", call.sound, call.toggleSound)}
        />
        <button type="button" className="ctl" aria-expanded={chatOpen} onClick={() => setChatOpen(!chatOpen)}>
          <Icon name="chat" />
          <span>{r.chat}</span>
          {!chatOpen && incoming > read && (
            <span className="badge">
              <span aria-hidden="true">{incoming - read}</span>
              <span className="sr-only">{r.unread(incoming - read)}</span>
            </span>
          )}
        </button>
        {info.me === "therapist" && (
          <button type="button" className="ctl" onClick={() => setUrgent(true)}>
            <Icon name="alert" />
            <span>{r.urgent}</span>
          </button>
        )}
        <button type="button" className="ctl ctl-leave" onClick={() => setLeaving(true)}>
          <Icon name="leave" />
          <span>{r.leave}</span>
        </button>
      </div>
      <div className="stage-side" hidden={!chatOpen}>
        <ChatPanel info={info} quiet={!start.sound} messages={messages} pending={pending} online={online} send={send} />
      </div>
      {urgent && (
        <UrgentDialog
          session={info}
          phone={info.on_call_phone}
          inRoom
          told={told}
          onTold={() => {
            setTold(true);
            onExtended();
          }}
          onClose={() => setUrgent(false)}
        />
      )}
      {first.asking && (
        <Dialog
          title={r.askFirst[first.asking].title}
          onClose={() => first.answer(false)}
          actions={
            <>
              <Button variant="primary" onClick={() => first.answer(true)}>
                {r.askFirst[first.asking].yes}
              </Button>
              <Button onClick={() => first.answer(false)}>{r.askFirst[first.asking].no}</Button>
            </>
          }
        >
          <p>{r.askFirst[first.asking].body}</p>
        </Dialog>
      )}
      {leaving && (
        <Dialog
          title={r.leaveTitle}
          onClose={() => setLeaving(false)}
          actions={
            <>
              <Button variant="danger" onClick={() => nav(homeOf(info), { state: { left: info.id } })}>
                {r.leave}
              </Button>
              <Button onClick={() => setLeaving(false)}>{r.stay}</Button>
              {info.me === "patient" && serverNow() >= Date.parse(info.starts_at) && (
                <Button variant="text" onClick={() => nav("/bookings", { state: { left: info.id, report: info.id } })}>
                  {r.leaveReport}
                </Button>
              )}
            </>
          }
        >
          <p>{r.leaveUntil(f.time(info.closes_at))}</p>
          {extended && info.on_call_phone && <CallLine label={r.onCall} number={info.on_call_phone} />}
        </Dialog>
      )}
    </main>
  );
}
