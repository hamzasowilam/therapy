import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "../../components/feedback";
import { useT } from "../../i18n";
import { createCall, type Call, type CallState } from "../../lib/call";
import { openChat, type Chat, type Outgoing } from "../../lib/chat";
import { errorText } from "../../lib/errors";
import type { ChatMessage } from "../../lib/types";
import type { Start } from "./types";

type Attach = (el: HTMLVideoElement) => void;

/** The call: state, the other person, and the three switches. */
export function useCall(id: string, start: Start) {
  const r = useT().room;
  const [state, setState] = useState<CallState>("connecting");
  const [peer, setPeer] = useState(false);
  const [peerVideo, setPeerVideo] = useState<Attach | null>(null);
  const [mic, setMic] = useState(start.mic);
  const [sound, setSound] = useState(start.sound);
  const [camera, setCamera] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const call = useRef<Call | null>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const wanted = useRef(start); // what a reconnect should restore
  const blocked = useRef(r.micBlocked);
  useEffect(() => {
    blocked.current = r.micBlocked;
  }, [r]);

  useEffect(() => {
    let gone = false;
    let mine: Call | null = null;
    const only =
      <T>(fn: (x: T) => void) =>
      (x: T) =>
        void (gone || fn(x));
    const connect = async () => {
      try {
        const c = await createCall({
          onState: only(setState),
          onPeer: only(setPeer),
          onMic: only((on: boolean) => {
            setMic(on);
            if (on || !wanted.current.mic) return;
            wanted.current = { ...wanted.current, mic: false };
            toast(blocked.current, { bad: true });
          }),
          onPeerVideo: only((a: Attach | null) => setPeerVideo(() => a)),
        });
        if (gone) return;
        mine = call.current = c;
        setCamera(false);
        c.setSound(wanted.current.sound);
        await c.connect(id, wanted.current.mic);
      } catch {
        if (!gone) setState("failed");
      }
    };
    void connect();
    return () => {
      gone = true;
      mine?.leave();
    };
  }, [id, attempt]);

  const toggleMic = async () => {
    const on = !mic;
    wanted.current = { ...wanted.current, mic: on };
    try {
      await call.current?.setMic(on);
      setMic(on);
    } catch {
      wanted.current = { ...wanted.current, mic: false };
      setMic(false);
      toast(r.micBlocked, { bad: true });
    }
  };
  const toggleSound = () => {
    const on = !sound;
    call.current?.setSound(on);
    wanted.current = { ...wanted.current, sound: on };
    setSound(on);
  };
  const toggleCamera = async () => {
    const on = !camera;
    setCamera(on);
    try {
      await call.current?.setCamera(on, preview.current);
    } catch {
      setCamera(false);
      toast(r.camBlocked, { bad: true });
    }
  };
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, peer, peerVideo, mic, sound, camera, preview, toggleMic, toggleSound, toggleCamera, retry };
}

export type Pending = { out: Outgoing; failed: boolean };
const PATIENCE_MS = 10_000;

/** Chat has its own connection: if video cannot start, the session can still happen. A message you send stays on
 *  screen as "sending" until the server has it, and can be sent again if it never gets there. */
export function useChat(id: string) {
  const t = useT();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [online, setOnline] = useState(false);
  const [chat, setChat] = useState<Chat | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const fail = useCallback((cid: string) => setPending((all) => all.map((p) => (p.out.cid === cid ? { ...p, failed: true } : p))), []);
  const dict = useRef(t);
  useEffect(() => {
    dict.current = t;
  });
  useEffect(() => {
    const c = openChat(id, {
      // the same message can come twice: again after a reconnect, or because it was sent again
      onMessage: (m) => {
        setMessages((all) => (all.some((x) => x.id === m.id || (m.cid && x.cid === m.cid)) ? all : [...all, m]));
        if (m.cid) setPending((all) => all.filter((p) => p.out.cid !== m.cid));
      },
      onOnline: setOnline,
      onError: (code, cid) => {
        if (cid) fail(cid);
        toast(code === "rate_limited" ? dict.current.room.chatRate : dict.current.errors.generic, { bad: true });
      },
      onClosed: (e) => {
        setOnline(false);
        toast(errorText(e, dict.current), { bad: true });
      },
    });
    setChat(c);
    return () => c.close();
  }, [id, fail]);
  const send = useCallback(
    (out: Outgoing) => {
      setPending((all) => [...all.filter((p) => p.out.cid !== out.cid), { out, failed: false }]);
      if (chat?.send(out)) setTimeout(() => fail(out.cid), PATIENCE_MS);
      else fail(out.cid);
    },
    [chat, fail],
  );
  return { messages, pending, online, send };
}
