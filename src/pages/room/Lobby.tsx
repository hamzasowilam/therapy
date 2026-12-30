import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Notice } from "../../components/feedback";
import { Button } from "../../components/form";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { useAuth } from "../../lib/auth";
import { useFormat } from "../../lib/format";
import { homeOf, type Info, type Start } from "./types";

/** Live input level, so people can check their microphone before anyone else is on the line. The audio goes nowhere. */
function MicMeter({ stream }: { stream: MediaStream }) {
  const r = useT().room;
  const [heard, setHeard] = useState<boolean | null>(null); // null until there has been time to speak
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const ctx = new AudioContext();
    void ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    const silence = setTimeout(() => setHeard((h) => h ?? false), 5000);
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(data);
      const rms = Math.sqrt(data.reduce((s, v) => s + ((v - 128) / 128) ** 2, 0) / data.length);
      bar.current?.style.setProperty("--level", String(Math.min(1, rms * 6)));
      if (rms > 0.04) setHeard(true);
    }, 60);
    return () => {
      clearInterval(timer);
      clearTimeout(silence);
      void ctx.close();
    };
  }, [stream]);
  return (
    <>
      <span className="meter" aria-hidden="true">
        <span ref={bar} />
      </span>
      <p className="small" role="status">
        {heard === null ? r.speak : heard ? r.heard : r.notHeard}
      </p>
    </>
  );
}

const release = (s: MediaStream | null) => s?.getTracks().forEach((x) => x.stop());

/** Asks for the microphone or camera while `test` is not zero, and again each time it changes. Lets go of it as soon as
 *  it is turned off or the page is left. */
function useDevice(kind: "audio" | "video", test: number, onBlocked: () => void) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const blocked = useRef(onBlocked);
  useEffect(() => {
    let mine: MediaStream | null = null;
    let gone = false;
    const ask = async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ [kind]: true });
        if (gone) return release(s);
        mine = s;
        setStream(s);
      } catch {
        if (!gone) blocked.current();
      }
    };
    if (test) void ask();
    return () => {
      gone = true;
      release(mine);
      setStream(null);
    };
  }, [kind, test]);
  return stream;
}

/** The therapist's own picture, before anyone else is there. It is sent nowhere. */
function CameraCheck() {
  const r = useT().room;
  const [on, setOn] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const stream = useDevice("video", Number(on), () => {
    setBlocked(true);
    setOn(false);
  });
  const show = useCallback(
    (el: HTMLVideoElement | null) => {
      if (el) el.srcObject = stream;
    },
    [stream],
  );
  return (
    <div className="stack" style={{ "--gap": "0.75rem" }}>
      {stream && <video ref={show} className="lobby-camera" autoPlay playsInline muted aria-label={r.cameraPreview} />}
      <div>
        <Button
          small
          onClick={() => {
            setBlocked(false);
            setOn(!on);
          }}
        >
          {on ? r.cameraStop : r.cameraCheck}
        </Button>
      </div>
      {stream && <p className="small">{r.cameraPrivate}</p>}
      {blocked && <Notice tone="warn">{r.camBlocked}</Notice>}
    </div>
  );
}

export function Lobby({ info, onJoin }: { info: Info; onJoin: (s: Start) => void }) {
  const t = useT();
  const f = useFormat();
  const r = t.room;
  const forTherapist = useAuth((s) => s.role === "THERAPIST");
  const [mic, setMic] = useState(true); // whether to join with it. It is not opened until they test it or join
  const [test, setTest] = useState(0); // counts up with each test
  const [blocked, setBlocked] = useState(false);
  const stream = useDevice("audio", mic ? test : 0, () => {
    setBlocked(true);
    setMic(false);
  });
  return (
    <main id="main" tabIndex={-1} className="lobby">
      <img
        src="/img/two-1200.webp"
        srcSet="/img/two-700.webp 700w, /img/two-1200.webp 1200w"
        sizes="(max-width: 48rem) 100vw, 30rem"
        alt=""
      />
      <div className="stack">
        <h1>{r.checkTitle}</h1>
        <p>
          <strong>
            <bdi>{info.other}</bdi>
          </strong>
          <br />
          {f.when(info.starts_at)}
        </p>
        {forTherapist && <p>{t.practice.onlyAlias}</p>}
        {forTherapist && (
          <section className="lobby-start">
            <h2>{r.startTitle}</h2>
            <ul className="bullets">
              {r.startSteps.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
        )}
        <p>{r.checkBody}</p>
        <p>{r.overheard}</p>
        <div className="lobby-mic">
          <button
            type="button"
            className="ctl"
            aria-pressed={mic}
            aria-label={r.mic}
            onClick={() => {
              setBlocked(false);
              setTest(0);
              setMic(!mic);
            }}
          >
            <Icon name={mic ? "mic" : "micOff"} />
          </button>
          <div>
            <p>
              {r.mic}: {mic ? r.onWhenJoined : r.off}
            </p>
            {stream && <MicMeter key={stream.id} stream={stream} />}
            {mic && (
              <Button small variant="text" onClick={() => setTest(test + 1)}>
                {test ? r.testAgain : r.testMic}
              </Button>
            )}
          </div>
        </div>
        {blocked && <Notice tone="warn">{r.micBlocked}</Notice>}
        {forTherapist && <CameraCheck />}
        <div className="row lobby-join">
          <Button variant="primary" onClick={() => onJoin({ mic, sound: true })}>
            {r.join}
          </Button>
          <Button onClick={() => onJoin({ mic: false, sound: false })}>{r.joinChat}</Button>
        </div>
        <p className="small">{r.chatOnly}</p>
        <p>
          <Link to={homeOf(info)}>{r.back}</Link>
        </p>
      </div>
    </main>
  );
}
