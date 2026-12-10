import type { ScreeningAction } from "../screening-intent";
import type { Room, Track } from "livekit-client";
import type { ControlPadInput } from "../../browser/use-control-pad";
import { liveApi, LiveApiError } from "../live-api";

type Phase = "idle" | "connecting" | "connected" | "reconnecting" | "leaving";

export type CameraTile = { id: string; name: string; video?: Track };

type Snapshot = {
  phase: Phase;
  active: boolean | null;
  error: string;
  video?: Track;
  audio: { id: string; track: Track }[];
  cameras: CameraTile[];
  camera: boolean;
  microphone: boolean;
  browserStarted: boolean;
  browserOnline: boolean;
  browserInputIdentity?: string;
  publisher: string;
  sharing: boolean;
  audioBlocked: boolean;
};

const initial: Snapshot = {
  phase: "idle",
  active: null,
  error: "",
  publisher: "",
  sharing: false,
  audioBlocked: false,
  audio: [],
  cameras: [],
  camera: false,
  microphone: false,
  browserStarted: false,
  browserOnline: false,
  browserInputIdentity: undefined,
};

function message(error: unknown, fallback: string) {
  return error instanceof LiveApiError ? error.message : fallback;
}

export class BrowserCall {
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = initial;
  private generation = 0;
  private room?: Room;
  private joined = false;
  private callId?: string;
  private inputEncoder = new TextEncoder();

  constructor(
    readonly roomId: string | null,
    readonly canStartCall: boolean,
    readonly canStartBrowser: boolean,
  ) {}

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private update(next: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...next };
    this.listeners.forEach((listener) => listener());
  }

  private async refresh() {
    if (!this.roomId || this.snapshot.phase !== "idle") return;
    const generation = this.generation;
    try {
      const id = await liveApi.activeCall(this.roomId);
      if (generation === this.generation && this.snapshot.phase === "idle")
        this.update({ active: Boolean(id) });
    } catch (error) {
      if (generation === this.generation && this.snapshot.phase === "idle") {
        this.update({
          active: null,
          error: message(error, "Could not check this call."),
        });
      }
    }
  }

  watch() {
    if (!this.roomId) return;
    void this.refresh();
    const timer = window.setInterval(() => void this.refresh(), 8000);
    const leavePage = (event: PageTransitionEvent) => {
      if (!event.persisted) this.dispose();
    };
    window.addEventListener("pagehide", leavePage);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", leavePage);
      this.dispose();
    };
  }

  private async release() {
    const room = this.room;
    const joined = this.joined;
    this.room = undefined;
    this.callId = undefined;
    this.joined = false;
    if (room) room.removeAllListeners();
    try {
      if (room) await room.disconnect();
    } finally {
      if (joined && this.roomId) await liveApi.leaveCall(this.roomId);
    }
  }

  private dispose() {
    this.generation++;
    void this.release().catch(() => {});
  }

  connect = async (action?: ScreeningAction) => {
    if (action === "start" && this.snapshot.phase === "connected") {
      await this.startBrowser();
      return;
    }
    if (!this.roomId || this.snapshot.phase !== "idle") return;
    const id = this.roomId;
    const generation = ++this.generation;
    this.update({ error: "", phase: "connecting" });
    try {
      const sdk = await import("livekit-client");
      const existing = await liveApi.activeCall(id);
      if (this.generation !== generation) return;
      if (!existing && (action === "join" || !this.canStartCall)) {
        this.update({ phase: "idle", active: false, error: action === "join" ? "This screening has ended." : "" });
        return;
      }
      const credentials = existing
        ? await liveApi.joinCall(id)
        : await liveApi.startCall(id).catch((error) => {
            if (error instanceof LiveApiError && error.status === 409)
              return liveApi.joinCall(id);
            throw error;
          });
      if (this.generation !== generation) {
        await liveApi.leaveCall(id);
        return;
      }
      this.joined = true;
      this.callId = credentials.callId;
      const room = new sdk.Room({ adaptiveStream: true, dynacast: true });
      this.room = room;
      const sync = () => {
        if (this.room !== room) return;
        const participants = [...room.remoteParticipants.values()];
        const possible = participants.flatMap((person) =>
          [...person.videoTrackPublications.values()]
            .filter(
              (publication) => publication.videoTrack && !publication.isMuted,
            )
            .map((publication) => ({ person, publication })),
        );
        const browser = participants.find((person) =>
          person.identity.startsWith("browser-"),
        );
        const pick =
          possible.find(({ person }) => person === browser) ??
          possible.find(
            ({ publication }) =>
              publication.source === sdk.Track.Source.ScreenShare,
          );
        const publication = room.localParticipant.getTrackPublication(
          sdk.Track.Source.ScreenShare,
        );
        const local = publication && publication.videoTrack;
        const me = room.localParticipant;
        const cameras = [
          me,
          ...participants.filter(
            (person) => !person.identity.startsWith("browser-"),
          ),
        ]
          .map((person) => {
            const camera = person.getTrackPublication(sdk.Track.Source.Camera);
            return {
              id: person.identity,
              name: person === me ? "You" : person.name || person.identity,
              video: camera && !camera.isMuted ? camera.videoTrack : undefined,
            };
          });
        const audio = participants.flatMap((person) =>
          [...person.audioTrackPublications.values()].flatMap((publication) =>
            publication.audioTrack && !publication.isMuted
              ? [{ id: publication.trackSid, track: publication.audioTrack }]
              : [],
          ),
        );
        this.update({
          video: (pick && pick.publication.videoTrack) ?? local,
          audio,
          cameras,
          browserOnline: Boolean(browser),
          browserInputIdentity:
            browser && pick && pick.person === browser
              ? "input-" + browser.identity
              : undefined,
          browserStarted:
            this.snapshot.browserOnline && !browser
              ? false
              : this.snapshot.browserStarted,
          camera: me.isCameraEnabled,
          microphone: me.isMicrophoneEnabled,
          publisher: pick
            ? pick.person.name || pick.person.identity
            : local
              ? "Your screen"
              : "",
          sharing: Boolean(local),
          audioBlocked: !room.canPlaybackAudio,
        });
      };
      const events = sdk.RoomEvent;
      room
        .on(events.TrackSubscribed, sync)
        .on(events.TrackUnsubscribed, () => queueMicrotask(sync))
        .on(events.LocalTrackPublished, sync)
        .on(events.LocalTrackUnpublished, sync)
        .on(events.TrackMuted, sync)
        .on(events.TrackUnmuted, sync)
        .on(events.ParticipantConnected, sync)
        .on(events.ParticipantDisconnected, sync)
        .on(events.AudioPlaybackStatusChanged, sync)
        .on(events.Reconnecting, () => this.update({ phase: "reconnecting" }))
        .on(events.Reconnected, () => {
          this.update({ phase: "connected" });
          sync();
        })
        .on(events.Disconnected, () => {
          if (this.snapshot.phase === "connecting") return;
          void this.leave("The media connection closed.");
        });
      await room.connect(credentials.url, credentials.token);
      if (this.generation !== generation) return;
      this.update({ phase: "connected", active: true });
      sync();
      if (action === "start") await this.startBrowser();
    } catch (error) {
      if (this.generation !== generation) return;
      const detail = message(
        error,
        "Could not reach LiveKit. Check the public SFU address and ICE connectivity.",
      );
      await this.leave(detail);
    }
  };

  leave = async (reason = "") => {
    if (this.snapshot.phase === "leaving") return;
    const generation = ++this.generation;
    this.update({ phase: "leaving" });
    let error = reason;
    try {
      await this.release();
    } catch (cause) {
      error = message(cause, "Could not confirm departure with the server.");
    }
    if (this.generation === generation) {
      this.update({ ...initial, video: undefined, error });
      void this.refresh();
    }
  };

  sendBrowserInput = (input: ControlPadInput) => {
    const { room, snapshot } = this;
    if (
      !room ||
      !this.canStartBrowser ||
      snapshot.phase !== "connected" ||
      !snapshot.browserInputIdentity
    )
      return;

    const payload = this.inputEncoder.encode(
      JSON.stringify(input),
    );
    const error = "Could not send input to the shared browser.";
    void room.localParticipant
      .publishData(payload, {
        reliable: input.type !== "mouse_move_normalized",
        destinationIdentities: [snapshot.browserInputIdentity],
      })
      .then(
        () => {
          if (this.room === room && this.snapshot.error === error)
            this.update({ error: "" });
        },
        () => {
          if (
            this.room === room &&
            this.snapshot.phase === "connected" &&
            this.snapshot.error !== error
          )
            this.update({ error });
        },
      );
  };

  startBrowser = async () => {
    const { room, roomId, callId } = this;
    if (
      !room ||
      !roomId ||
      !callId ||
      !this.canStartBrowser ||
      this.snapshot.phase !== "connected" ||
      this.snapshot.browserOnline ||
      this.snapshot.browserStarted
    )
      return;
    this.update({ error: "", browserStarted: true });
    try {
      await liveApi.startBrowser(roomId, callId);
    } catch (error) {
      if (this.room !== room) return;
      if (error instanceof LiveApiError && error.code === "browser_exists")
        this.update({ browserStarted: true });
      else
        this.update({ browserStarted: false, error: message(error, "Could not start the browser.") });
    }
  };

  toggleDevice = async (device: "camera" | "microphone") => {
    const room = this.room;
    if (!room || this.snapshot.phase !== "connected") return;
    const me = room.localParticipant;
    this.update({ error: "" });
    try {
      if (device === "camera") await me.setCameraEnabled(!me.isCameraEnabled);
      else await me.setMicrophoneEnabled(!me.isMicrophoneEnabled);
      if (this.room === room)
        this.update({
          camera: me.isCameraEnabled,
          microphone: me.isMicrophoneEnabled,
        });
    } catch {
      if (this.room === room)
        this.update({
          error:
            "Could not change the " +
            device +
            ". Check your device and permissions.",
        });
    }
  };

  toggleShare = async () => {
    const room = this.room;
    if (!room || this.snapshot.phase !== "connected") return;
    this.update({ error: "" });
    try {
      await room.localParticipant.setScreenShareEnabled(
        !this.snapshot.sharing,
        { audio: true },
      );
    } catch (error) {
      if (this.room !== room) return;
      if (error instanceof Error && error.name === "NotAllowedError") {
        this.update({ error: "Screen sharing was cancelled or denied." });
      } else {
        this.update({
          error: "Screen sharing is unavailable in this browser.",
        });
      }
    }
  };

  enableAudio = async () => {
    try {
      if (this.room) await this.room.startAudio();
    } catch {
      this.update({ error: "Could not play audio on this device." });
    }
  };
}
