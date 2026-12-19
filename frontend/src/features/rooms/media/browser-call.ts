import { type QueryClient } from '@tanstack/react-query'
import { runMutation } from '../../../lib/query'
import { activeCall } from '../use-live-room-list'
import type { ScreeningAction } from "../screening-intent";
import type { Room, Track } from "livekit-client";
import type { ControlPadInput } from "../../browser/use-control-pad";
import { liveApi, LiveApiError } from "../live-api";

function isViewer(person: { identity: string }) {
  return !person.identity.startsWith("browser-") && !person.identity.startsWith("input-browser-");
}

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
  browserBusy: "start" | "stop" | null;
  browserOnline: boolean;
  controlsBrowser: boolean;
  browserInputIdentity?: string;
  publisher: string;
  sharing: boolean;
  audioBlocked: boolean;
};

export function connectedStageStatus(state: Snapshot) {
  if (state.browserBusy === "stop") return "Stopping the shared browser…";
  if (state.browserOnline) return "Waiting for a browser stream.";
  if (state.browserStarted) return "Starting the shared browser…";
  if (state.sharing) return "Starting screen share…";
  return "No browser running.";
}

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
  browserBusy: null,
  browserOnline: false,
  controlsBrowser: false,
  browserInputIdentity: undefined,
};

function message(error: unknown, fallback: string) {
  return error instanceof LiveApiError ? error.message : fallback;
}

const clipboardTopic = "shiba.clipboard";
const maxClipboardPacketBytes = 15 * 1024;

export class BrowserCall {
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = initial;
  private generation = 0;
  private presenceError = "";
  private room?: Room;
  private joined = false;
  private callId?: string;
  private stopTimer?: ReturnType<typeof setTimeout>;
  private inputEncoder = new TextEncoder();
  private clipboardCopy?: {
    id: string;
    sender: string;
    finish: (text?: string, error?: string) => void;
  };

  constructor(
    private readonly client: QueryClient,
    readonly roomId: string | null,
    public canStartCall: boolean,
    public canStartBrowser: boolean,
    private readonly playSound: (event: "join" | "leave") => void,
  ) {}

  updatePermissions(canStartCall: boolean, canStartBrowser: boolean) {
    this.canStartCall = canStartCall;
    this.canStartBrowser = canStartBrowser;
    if (!canStartBrowser && this.clipboardCopy) this.clipboardCopy.finish();
  }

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
      const id = await this.client.fetchQuery(activeCall(this.roomId));
      if (generation === this.generation && this.snapshot.phase === "idle") {
        this.update({ active: Boolean(id), error: this.snapshot.error === this.presenceError ? "" : this.snapshot.error });
        this.presenceError = "";
      }
    } catch (error) {
      if (generation === this.generation && this.snapshot.phase === "idle") {
        this.presenceError = message(error, "Could not check this call.");
        this.update({ active: null, error: this.presenceError });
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
    clearTimeout(this.stopTimer);
    this.stopTimer = undefined;
    if (this.clipboardCopy) this.clipboardCopy.finish();
    const room = this.room;
    const joined = this.joined;
    this.room = undefined;
    this.callId = undefined;
    this.joined = false;
    if (room) room.removeAllListeners();
    try {
      if (room) await room.disconnect();
    } finally {
      const roomId = this.roomId;
      if (joined && roomId) await runMutation(this.client, () => liveApi.leaveCall(roomId));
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
      const existing = await this.client.fetchQuery(activeCall(id));
      if (this.generation !== generation) return;
      if (!existing && (action === "join" || !this.canStartCall)) {
        this.update({ phase: "idle", active: false, error: action === "join" ? "This screening has ended." : "" });
        return;
      }
      const credentials = existing
        ? await runMutation(this.client, () => liveApi.joinCall(id))
        : await runMutation(this.client, () => liveApi.startCall(id)).catch((error) => {
            if (error instanceof LiveApiError && error.status === 409)
              return runMutation(this.client, () => liveApi.joinCall(id));
            throw error;
          });
      if (this.generation !== generation) {
        await runMutation(this.client, () => liveApi.leaveCall(id));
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
          ...participants.filter(isViewer),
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
        const ownPod = "browser-" + me.identity;
        const legacy = browser && browser.identity.length === "browser-".length + 36;
        const controlsBrowser = Boolean(browser && me.identity &&
          (legacy ? credentials.browserPod === ownPod : browser.identity.startsWith(ownPod + "-")));
        const stopped = !browser && this.stopTimer !== undefined;
        if (stopped) {
          clearTimeout(this.stopTimer);
          this.stopTimer = undefined;
        }
        this.update({
          browserBusy: stopped ? null : this.snapshot.browserBusy,
          video: (pick && pick.publication.videoTrack) ?? local,
          audio,
          cameras,
          browserOnline: Boolean(browser),
          controlsBrowser,
          browserInputIdentity:
            controlsBrowser && browser && pick && pick.person === browser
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
      const presence = (event: "join" | "leave") => (person: { identity: string }) => {
        if (this.room !== room) return;
        sync();
        if (this.snapshot.phase === "connected" && isViewer(person)) this.playSound(event);
      };
      const events = sdk.RoomEvent;
      room
        .on(events.TrackSubscribed, sync)
        .on(events.TrackUnsubscribed, () => queueMicrotask(sync))
        .on(events.LocalTrackPublished, sync)
        .on(events.LocalTrackUnpublished, sync)
        .on(events.TrackMuted, sync)
        .on(events.TrackUnmuted, sync)
        .on(events.ParticipantConnected, presence("join"))
        .on(events.ParticipantDisconnected, presence("leave"))
        .on(events.AudioPlaybackStatusChanged, sync)
        .on(events.DataReceived, (payload, participant, _kind, topic) => {
          const copy = this.clipboardCopy;
          if (this.room !== room || !copy || topic !== clipboardTopic ||
            !participant || participant.identity !== copy.sender || this.snapshot.browserInputIdentity !== copy.sender ||
            payload.byteLength > maxClipboardPacketBytes) return;
          try {
            const reply = JSON.parse(new TextDecoder().decode(payload));
            if (!reply || reply.id !== copy.id) return;
            if (typeof reply.text === "string") copy.finish(reply.text);
            else if (typeof reply.error === "string") copy.finish(undefined, reply.error);
          } catch {}
        })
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

    if (input.type === "clipboard_copy") {
      this.copyBrowserText(room, snapshot.browserInputIdentity);
      return;
    }

    const payload = this.inputEncoder.encode(JSON.stringify(input));
    if (input.type === "clipboard_paste" && payload.byteLength > maxClipboardPacketBytes) {
      this.update({ error: "This text is too large to paste into the shared browser (15 KiB per transfer)." });
      return;
    }
    const error = "Could not send input to the shared browser.";
    void room.localParticipant
      .publishData(payload, {
        reliable: true,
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

  private copyBrowserText(room: Room, sender: string) {
    if (!navigator.clipboard || !navigator.clipboard.write || typeof ClipboardItem !== "function") {
      this.update({ error: "Clipboard copy requires a browser that supports clipboard access on HTTPS or localhost." });
      return;
    }

    if (this.clipboardCopy) this.clipboardCopy.finish();
    if (this.snapshot.error) this.update({ error: "" });
    const id = crypto.randomUUID();
    let settled = false;
    let receivedText = false;
    const contents = new Promise<Blob>((resolve, reject) => {
      const timeout = window.setTimeout(() => finish(undefined, "The shared browser did not respond to copy."), 2500);
      const finish = (text?: string, error?: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        receivedText = text !== undefined;
        if (text !== undefined) resolve(new Blob([text], { type: "text/plain" }));
        else reject(new Error(error ?? ""));
        if (error) this.update({ error });
      };
      this.clipboardCopy = { id, sender, finish };
    });
    void contents.catch(() => {});
    void navigator.clipboard.write([new ClipboardItem({ "text/plain": contents })])
      .catch(() => {
        const copy = this.clipboardCopy;
        if (this.room !== room || !copy || copy.id !== id || (settled && !receivedText)) return;
        copy.finish();
        this.update({ error: "Could not write to your clipboard. Check your browser permissions." });
      })
      .finally(() => {
        if (this.clipboardCopy && this.clipboardCopy.id === id) this.clipboardCopy = undefined;
      });
    void room.localParticipant.publishData(
      this.inputEncoder.encode(JSON.stringify({ type: "clipboard_copy", data: { id } })),
      { reliable: true, destinationIdentities: [sender] },
    ).catch(() => {
      if (this.clipboardCopy && this.clipboardCopy.id === id)
        this.clipboardCopy.finish(undefined, "Could not send copy to the shared browser.");
    });
  }

  startBrowser = async () => {
    const { room, roomId, callId } = this;
    if (
      !room ||
      !roomId ||
      !callId ||
      !this.canStartBrowser ||
      this.snapshot.phase !== "connected" ||
      this.snapshot.browserOnline || this.snapshot.browserBusy ||
      this.snapshot.browserStarted
    )
      return;
    this.update({ error: "", browserStarted: true, browserBusy: "start" });
    try {
      await runMutation(this.client, () => liveApi.startBrowser(roomId, callId));
    } catch (error) {
      if (this.room !== room) return;
      if (error instanceof LiveApiError && error.code === "browser_exists")
        this.update({ browserStarted: true });
      else
        this.update({ browserStarted: false, error: message(error, "Could not start the browser.") });
    } finally {
      if (this.room === room) this.update({ browserBusy: null });
    }
  };

  stopBrowser = async () => {
    const { room, roomId, callId, snapshot } = this;
    if (!room || !roomId || !callId || !this.canStartBrowser || snapshot.phase !== "connected" ||
      snapshot.browserBusy || !(snapshot.browserOnline || snapshot.browserStarted)) return;
    this.update({ browserBusy: "stop", error: "" });
    try {
      await runMutation(this.client, () => liveApi.stopBrowser(roomId, callId));
      if (this.room !== room) return;
      if (!this.snapshot.browserOnline) {
        this.update({ browserStarted: false, browserBusy: null });
        return;
      }
      this.stopTimer = setTimeout(() => {
        this.stopTimer = undefined;
        this.update({ browserBusy: null, error: "The browser is still connected. Try stopping it again." });
      }, 30_000);
      this.update({ browserStarted: false });
    } catch (error) {
      if (this.room === room) this.update({ browserBusy: null, error: message(error, "Could not stop the browser.") });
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
