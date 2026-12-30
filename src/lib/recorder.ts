import { useCallback, useEffect, useRef, useState } from "react";

const TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"];
export const MAX_NOTE_S = 110; // the server accepts up to 120 seconds

type Note = { blob: Blob; ms: number };
type Take = { recorder: MediaRecorder; stream: MediaStream; chunks: Blob[]; started: number };
const letGo = (stream: MediaStream) => stream.getTracks().forEach((x) => x.stop());

/** One voice note at a time. The microphone is released as soon as recording stops or the page is left, also when
 *  someone leaves while the browser is still asking for permission. */
export function createRecorder(openMic = () => navigator.mediaDevices.getUserMedia({ audio: true })) {
  let take: Take | null = null;
  let starting = false;
  let closed = false;
  let round = 0; // goes up when a recording is thrown away, so nothing of it can come back

  return {
    seconds: () => (take ? Math.floor((Date.now() - take.started) / 1000) : null),

    async start(): Promise<boolean> {
      if (take || starting || closed) return false;
      starting = true;
      const mine = round;
      try {
        const stream = await openMic();
        if (closed || mine !== round) {
          letGo(stream);
          return false;
        }
        try {
          const type = TYPES.find((x) => MediaRecorder.isTypeSupported(x));
          const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 });
          const chunks: Blob[] = [];
          recorder.ondataavailable = (e) => void (e.data.size && chunks.push(e.data));
          recorder.start(1000);
          take = { recorder, stream, chunks, started: Date.now() };
          return true;
        } catch (e) {
          letGo(stream);
          throw e;
        }
      } finally {
        starting = false;
      }
    },

    /** The note, or null when it is thrown away. */
    stop(keep: boolean): Promise<Note | null> {
      if (!keep) round++;
      const mine = round;
      const cur = take;
      take = null;
      if (!cur) return Promise.resolve(null);
      const ms = Math.min(Date.now() - cur.started, 120_000);
      return new Promise((resolve) => {
        cur.recorder.onstop = () => {
          letGo(cur.stream);
          const type = cur.recorder.mimeType.split(";")[0];
          resolve(keep && mine === round && cur.chunks.length ? { blob: new Blob(cur.chunks, { type }), ms } : null);
        };
        cur.recorder.stop();
      });
    },

    close(): void {
      closed = true;
      void this.stop(false);
    },
  };
}

export function useRecorder(onError: () => void) {
  const rec = useRef<ReturnType<typeof createRecorder> | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    const mine = createRecorder();
    rec.current = mine;
    return () => mine.close();
  }, []);
  const recording = seconds !== null;
  const [full, setFull] = useState<Note | null>(null); // stopped at the limit, and waiting for someone to decide
  useEffect(() => {
    if (!recording || full) return;
    const i = setInterval(() => {
      const s = rec.current?.seconds() ?? null;
      setSeconds(s);
      if (s !== null && s >= MAX_NOTE_S) void rec.current?.stop(true).then((note) => (note ? setFull(note) : setSeconds(null)));
    }, 500);
    return () => clearInterval(i);
  }, [recording, full]);

  const start = useCallback(async () => {
    try {
      if (!(await rec.current?.start())) return false;
      setSeconds(0);
      return true;
    } catch {
      onError();
      return false;
    }
  }, [onError]);
  const stop = useCallback(
    async (keep: boolean) => {
      setSeconds(null);
      setFull(null);
      if (full) return keep ? full : null;
      return (await rec.current?.stop(keep)) ?? null;
    },
    [full],
  );
  return { seconds, full: full !== null, start, stop, supported: typeof MediaRecorder !== "undefined" };
}
