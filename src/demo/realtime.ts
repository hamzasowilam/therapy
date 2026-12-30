// A pretend call and chat, so the session room can be tried without a server. Your microphone and camera stay in this tab.
import type { Call, CallHandlers } from "../lib/call";
import type { Chat, ChatHandlers } from "../lib/chat";
import { useAuth } from "../lib/auth";
import { useLang } from "../i18n";
import type { ChatMessage } from "../lib/types";

export function demoCall(h: CallHandlers): Call {
  let timers: ReturnType<typeof setTimeout>[] = [];
  let video: MediaStream | null = null;
  const stopVideo = () => {
    video?.getTracks().forEach((t) => t.stop());
    video = null;
  };
  return {
    async connect(_id, micOn) {
      h.onState("connecting");
      h.onMic(micOn);
      timers = [setTimeout(() => h.onState("connected"), 900), setTimeout(() => h.onPeer(true), 4500)];
    },
    async setMic(on) {
      h.onMic(on); // nobody is listening in the demo
    },
    setSound() {
      /* and nobody is speaking */
    },
    async setCamera(on, preview) {
      stopVideo();
      if (!on) return;
      video = await navigator.mediaDevices.getUserMedia({ video: true });
      if (preview) preview.srcObject = video;
    },
    leave() {
      timers.forEach(clearTimeout);
      stopVideo();
    },
  };
}

const LINES = {
  en: [
    "Hello, I’m glad you’re here. This is a scripted demo reply.",
    "Take your time. (Demo reply)",
    "Thank you for telling me. (Demo reply)",
  ],
  ar: ["أهلًا بك، يسعدني وجودك هنا. هذا رد تجريبي معدّ مسبقًا.", "خذ وقتك. (رد تجريبي)", "شكرًا على مشاركتك. (رد تجريبي)"],
};
/** The "urgent concern" button posts this card to both sides. */
export const demoHelp = (id: string): void => sinks.get(id)?.({ t: "help", from: "therapist" });
const sinks = new Map<string, (m: Partial<ChatMessage> & Pick<ChatMessage, "t" | "from">) => void>();
const logs = new Map<string, ChatMessage[]>();

export function demoChat(id: string, h: ChatHandlers): Chat {
  const me = useAuth.getState().role === "THERAPIST" ? "therapist" : "patient";
  const other = me === "patient" ? "therapist" : "patient";
  const log = logs.get(id) ?? [];
  logs.set(id, log);
  let replies = 0;
  let open = true;
  const post = (m: Partial<ChatMessage> & Pick<ChatMessage, "t" | "from">) => {
    const x = { id: crypto.randomUUID(), ts: Date.now(), text: null, note_id: null, dur: null, ...m };
    log.push(x);
    if (open) h.onMessage(x);
  };
  sinks.set(id, post);
  setTimeout(() => {
    if (open) {
      h.onOnline(true);
      log.forEach(h.onMessage);
    }
  }, 400);
  return {
    send(m) {
      const what =
        m.type === "text" ? { t: "text" as const, text: m.text } : { t: "voice" as const, note_id: m.note_id, dur: m.duration_ms };
      setTimeout(() => post({ ...what, from: me, cid: m.cid }), 250);
      const lines = LINES[useLang.getState().lang];
      if (replies < lines.length) {
        const text = lines[replies++];
        setTimeout(() => {
          if (open) post({ t: "text", from: other, text });
        }, 1600);
      }
      return true;
    },
    close() {
      open = false;
    },
  };
}
