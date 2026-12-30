import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CallLine } from "../../components/Crisis";
import { Dialog, toast } from "../../components/feedback";
import { Button } from "../../components/form";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { NUMBERS } from "../../lib/numbers";
import { useAuth } from "../../lib/auth";
import type { Outgoing } from "../../lib/chat";
import { errorText } from "../../lib/errors";
import { clock, useFormat } from "../../lib/format";
import { MAX_NOTE_S, useRecorder } from "../../lib/recorder";
import type { ChatMessage } from "../../lib/types";
import type { Info } from "./types";
import type { Pending } from "./useSession";

function VoiceNote({ sessionId, note }: { sessionId: string; note: ChatMessage }) {
  const t = useT();
  const r = t.room;
  const canKeep = useAuth((s) => s.role === "PATIENT" && s.track === "VERIFIED");
  const [url, setUrl] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  const path = `/sessions/${sessionId}/voice-notes/${note.note_id}`;
  const attempt = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      toast(errorText(e, t), { bad: true });
    }
  };
  // Links last a minute, so one is asked for at the moment of playing.
  const play = () => attempt(async () => setUrl((await api<{ url: string }>(`${path}/url`)).url));
  const keep = () =>
    attempt(async () => {
      await api(`${path}/save`, { method: "POST" });
      setKept(true);
      toast(r.voiceSaved);
    });
  return (
    <>
      {url ? (
        <audio src={url} controls autoPlay aria-label={r.voiceNote} />
      ) : (
        <button type="button" className="voice" aria-label={r.voicePlay} onClick={() => void play()}>
          <Icon name="play" />
          <span>{r.voiceNote}</span>
          {!!note.dur && <span>{clock(Math.max(1, note.dur / 1000))}</span>}
        </button>
      )}
      {canKeep && !kept && (
        <button type="button" className="voice small" onClick={() => void keep()}>
          <u>{r.voiceSave}</u>
        </button>
      )}
    </>
  );
}

function HelpCard() {
  const t = useT();
  return (
    <>
      <strong>{t.room.helpCard}</strong>
      <CallLine label={t.crisis.hotline} number={NUMBERS.hotline} />
      <CallLine label={t.crisis.emergency} number={NUMBERS.ambulance} />
      <p className="small">{t.crisis.danger}</p>
      <CallLine label={t.crisis.police} number={NUMBERS.police} />
      <CallLine label={t.crisis.women} number={NUMBERS.women} />
      <CallLine label={t.crisis.child} note={t.crisis.childNote} number={NUMBERS.child} />
    </>
  );
}

function Message({ m, info }: { m: ChatMessage; info: Info }) {
  const r = useT().room;
  const f = useFormat();
  const at = new Date(m.ts).toISOString();
  const mine = m.from === info.me;
  return (
    <li className={`msg ${m.t === "help" ? "msg-help" : mine ? "msg-me" : ""}`}>
      {m.t !== "help" && <span className="sr-only">{mine ? r.you : r[m.from === "therapist" ? "therapist" : "client"]}: </span>}
      {m.t === "help" ? <HelpCard /> : m.t === "voice" ? <VoiceNote sessionId={info.id} note={m} /> : <p dir="auto">{m.text}</p>}
      <time dateTime={at}>{f.time(at)}</time>
    </li>
  );
}

/** On its way, or not sent. It gives its place to the real message as soon as the server has it. */
function PendingMessage({ p, retry }: { p: Pending; retry: () => void }) {
  const t = useT();
  const r = t.room;
  return (
    <li className="msg msg-me msg-pending">
      {p.out.type === "text" ? <p dir="auto">{p.out.text}</p> : <p>{r.voiceNote}</p>}
      {p.failed ? (
        <p className="small">
          {r.notSent}{" "}
          <button type="button" onClick={retry}>
            {t.common.retry}
          </button>
        </p>
      ) : (
        <p className="small">{r.sending}</p>
      )}
    </li>
  );
}

type Props = {
  info: Info;
  messages: ChatMessage[];
  pending: Pending[];
  online: boolean;
  send: (out: Outgoing) => void;
  /** They joined with chat only, so the microphone is asked about before it is used. */
  quiet: boolean;
};

function Composer({ info, online, send, quiet, onSent }: Omit<Props, "messages" | "pending"> & { onSent: () => void }) {
  const t = useT();
  const r = t.room;
  const [text, setText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const agreed = useRef(!quiet);
  const blocked = useCallback(() => toast(r.micBlocked, { bad: true }), [r]);
  const { seconds, full, start, stop, supported } = useRecorder(blocked);
  const recording = seconds !== null;

  // The button that was pressed goes away, so its place is given to the one that follows.
  const sendButton = useRef<HTMLButtonElement>(null);
  const recordButton = useRef<HTMLButtonElement>(null);
  const was = useRef(recording);
  useEffect(() => {
    if (was.current === recording) return;
    was.current = recording;
    (recording ? sendButton : recordButton).current?.focus();
  }, [recording]);

  const post = (e?: FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || !online) return;
    onSent();
    setText("");
    send({ cid: crypto.randomUUID(), type: "text", text: body });
    box.current?.focus(); // the button they pressed has nothing left to send
  };
  const sendNote = async () => {
    const note = await stop(true);
    if (!note) return;
    setUploading(true);
    try {
      const { note_id } = await api<{ note_id: string }>(`/sessions/${info.id}/voice-notes`, { method: "POST", body: note.blob });
      onSent();
      send({ cid: crypto.randomUUID(), type: "voice", note_id, duration_ms: note.ms });
    } catch (e) {
      toast(errorText(e, t), { bad: true });
    } finally {
      setUploading(false);
    }
  };

  if (recording)
    return (
      <div className="composer composer-note">
        {!full && <span className="rec-dot" aria-hidden="true" />}
        <span className="composer-rec">
          <span role="status">{full ? r.voiceFull : r.voiceLimit(clock(MAX_NOTE_S))}</span>{" "}
          {!full && <span aria-hidden="true">{clock(seconds)}</span>}
        </span>
        <Button ref={sendButton} small variant="primary" onClick={() => void sendNote()}>
          {r.voiceSend}
        </Button>
        <Button small variant="text" onClick={() => void stop(false)}>
          {r.voiceDiscard}
        </Button>
      </div>
    );
  return (
    <form className="composer" onSubmit={post}>
      {supported && (
        <button
          ref={recordButton}
          type="button"
          className="btn btn-icon"
          aria-label={uploading ? r.voiceUploading : r.voice}
          aria-disabled={uploading || !online || undefined}
          onClick={() => (uploading || !online ? undefined : agreed.current ? void start() : setAsking(true))}
        >
          <Icon name="voice" />
        </button>
      )}
      <textarea
        ref={box}
        className="input"
        rows={1}
        dir="auto"
        aria-label={r.message}
        placeholder={r.message}
        value={text}
        maxLength={2000}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          post();
        }}
      />
      <button type="submit" className="btn btn-primary btn-icon" aria-label={r.send} disabled={!text.trim() || !online}>
        <Icon name="send" />
      </button>
      {asking && (
        <Dialog
          title={r.voiceAskTitle}
          onClose={() => setAsking(false)}
          actions={
            <>
              <Button
                variant="primary"
                onClick={() => {
                  agreed.current = true;
                  setAsking(false);
                  void start();
                }}
              >
                {r.voiceAskYes}
              </Button>
              <Button onClick={() => setAsking(false)}>{t.common.cancel}</Button>
            </>
          }
        >
          <p>{r.voiceAskBody}</p>
        </Dialog>
      )}
    </form>
  );
}

export function ChatPanel({ info, messages, pending, online, send, quiet }: Props) {
  const r = useT().room;
  const list = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    const el = list.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [messages, pending]);
  const follow = useCallback(() => {
    atEnd.current = true;
  }, []);
  return (
    <section className="chat" aria-label={r.chat}>
      <p className="chat-note small">{online ? `${r.chatNote}${info.me === "therapist" ? ` ${r.chatKeep}` : ""}` : r.chatOffline}</p>
      <div
        className="chat-list"
        ref={list}
        role="log"
        tabIndex={0}
        aria-label={r.chat}
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
      >
        <ol>
          {messages.length + pending.length === 0 && <li className="small soft">{r.chatEmpty}</li>}
          {messages.map((m) => (
            <Message key={m.id} m={m} info={info} />
          ))}
          {pending.map((p) => (
            <PendingMessage key={p.out.cid} p={p} retry={() => send(p.out)} />
          ))}
        </ol>
      </div>
      <Composer info={info} online={online} send={send} quiet={quiet} onSent={follow} />
    </section>
  );
}
