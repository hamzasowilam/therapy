import type { RemoteTrack, Room } from "livekit-client";

export type CallState = "idle" | "connecting" | "connected" | "reconnecting" | "ended" | "failed";
export type CallHandlers = {
  onState: (s: CallState) => void;
  onPeer: (present: boolean) => void;
  /** Whether the other side can hear us, whatever we asked for. */
  onMic: (on: boolean) => void;
  onPeerVideo: (attach: ((el: HTMLVideoElement) => void) | null) => void;
};
export interface Call {
  connect(sessionId: string, micOn: boolean): Promise<void>;
  setMic(on: boolean): Promise<void>;
  setCamera(on: boolean, preview: HTMLVideoElement | null): Promise<void>;
  /** Whether the other person is heard here. */
  setSound(on: boolean): void;
  leave(): void;
}

/** Video through LiveKit. The library is large, so it is only downloaded when someone opens a session. */
export async function createCall(h: CallHandlers): Promise<Call> {
  if (import.meta.env.MODE === "demo") return (await import("../demo/realtime")).demoCall(h);
  const [{ ConnectionState, Room: RoomClass, RoomEvent, Track }, { api }] = await Promise.all([import("livekit-client"), import("./api")]);
  let room: Room | null = null;
  let left = false;
  let muted = false;
  // Someone may change their mind while the browser is still asking for permission. The last press counts.
  const wanted = { mic: false, camera: false };
  const audio = new Set<HTMLMediaElement>();
  const show = (track: { attach(el: HTMLMediaElement): unknown }) => h.onPeerVideo((el) => void track.attach(el));
  const listen = (track: RemoteTrack) => {
    const el = track.attach();
    el.hidden = true;
    el.muted = muted;
    document.body.append(el);
    audio.add(el);
  };
  const silence = () => {
    audio.forEach((el) => el.remove());
    audio.clear();
  };

  return {
    async connect(id, micOn) {
      left = false;
      h.onState("connecting");
      try {
        const { url, token } = await api<{ url: string; token: string }>(`/sessions/${id}/join`, { method: "POST" });
        const r = new RoomClass({ adaptiveStream: true, dynacast: true });
        room = r;
        const peers = () => h.onPeer(r.remoteParticipants.size > 0);
        // looked at a moment later: when a call ends, its tracks go first, and that is not a blocked microphone
        const mic = () => setTimeout(() => r.state === ConnectionState.Connected && h.onMic(r.localParticipant.isMicrophoneEnabled));
        r.on(RoomEvent.ParticipantConnected, peers)
          .on(RoomEvent.ParticipantDisconnected, peers)
          .on(RoomEvent.TrackSubscribed, (track) => (track.kind === Track.Kind.Video ? show(track) : listen(track)))
          .on(RoomEvent.TrackUnsubscribed, (track) => {
            track.detach().forEach((el) => {
              if (audio.delete(el)) el.remove();
            });
            if (track.kind === Track.Kind.Video) h.onPeerVideo(null);
          })
          // Turning a camera off mutes the track rather than removing it: show the initials, not a frozen frame.
          .on(RoomEvent.TrackMuted, (pub, who) => {
            if (who.isLocal) mic();
            if (!who.isLocal && pub.kind === Track.Kind.Video) h.onPeerVideo(null);
          })
          .on(RoomEvent.TrackUnmuted, (pub, who) => {
            if (!who.isLocal && pub.kind === Track.Kind.Video && pub.track) show(pub.track);
          })
          .on(RoomEvent.LocalTrackPublished, mic)
          .on(RoomEvent.LocalTrackUnpublished, mic)
          .on(RoomEvent.Reconnecting, () => h.onState("reconnecting"))
          .on(RoomEvent.Reconnected, () => {
            h.onState("connected");
            peers();
          })
          .on(RoomEvent.Disconnected, () => {
            silence();
            h.onPeer(false);
            h.onPeerVideo(null);
            if (!left) h.onState("ended");
          });
        await r.connect(url, token);
        if (left) return void r.disconnect();
        h.onState("connected");
        peers();
        // a blocked microphone must not end the call, but the button may not say it is on
        wanted.mic = micOn;
        if (micOn) await r.localParticipant.setMicrophoneEnabled(true).catch(() => undefined);
        if (micOn && !wanted.mic) await r.localParticipant.setMicrophoneEnabled(false);
        mic();
      } catch (e) {
        if (!left) h.onState("failed");
        throw e;
      }
    },
    async setMic(on) {
      wanted.mic = on;
      await room?.localParticipant.setMicrophoneEnabled(on);
      if (on && !wanted.mic) await room?.localParticipant.setMicrophoneEnabled(false);
    },
    async setCamera(on, preview) {
      wanted.camera = on;
      const pub = await room?.localParticipant.setCameraEnabled(on);
      if (on && !wanted.camera) return void (await room?.localParticipant.setCameraEnabled(false));
      if (on && preview) pub?.track?.attach(preview);
    },
    setSound(on) {
      muted = !on;
      audio.forEach((el) => (el.muted = muted));
    },
    leave() {
      left = true;
      void room?.disconnect();
      room = null;
    },
  };
}
