import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import {
  FullScreenIcon, MaximizeIcon, MinimizeIcon, MicrophoneIcon, MicrophoneOffIcon, MinusIcon, AddIcon, VideocameraIcon, VideocameraOffIcon,
  SidebarMinimalisticIcon, EndCallIcon,
  MonitorIcon,
  VolumeLoudIcon,
} from "@solar-icons/react/linear";
import type { Track } from "livekit-client";
import { ControlPad } from "../../browser/controlpad";
import type { ControlPadInput } from "../../browser/use-control-pad";
import { BrowserCall } from "./browser-call";
import { Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { IconTooltipButton } from "../../../shared/ui/icon-tooltip-button";
import { participantInitials } from "../../cinema/cinema-data";
import { ScreeningIntent } from "../screening-intent";
import "./screening-media.css";

function Video({
  track,
  label,
  controlled = false,
  onInput,
}: {
  track: Track;
  label: string;
  controlled?: boolean;
  onInput?: (input: ControlPadInput) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const updateAspectRatio = () => {
      const { videoWidth, videoHeight } = element;
      setAspectRatio(videoWidth && videoHeight ? videoWidth / videoHeight : null);
    };
    if (controlled) element.addEventListener("resize", updateAspectRatio);
    track.attach(element);
    if (controlled) updateAspectRatio();
    return () => {
      if (controlled) element.removeEventListener("resize", updateAspectRatio);
      track.detach(element);
    };
  }, [controlled, track]);

  const video = <video autoPlay playsInline muted ref={ref} aria-label={label} />;
  return controlled ? (
    <ControlPad aspectRatio={aspectRatio} onInput={onInput}>
      {video}
    </ControlPad>
  ) : (
    video
  );
}

function Audio({ track }: { track: Track }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);
  return <audio autoPlay ref={ref} hidden />;
}

export function LiveBrowserPane({ roomId, canStartCall, canStartBrowser, chat }: {
  roomId: string; canStartCall: boolean; canStartBrowser: boolean; chat: ReactNode;
}) {
  const [call, setCall] = useState(() => new BrowserCall(roomId, canStartCall, canStartBrowser));
  if (call.roomId !== roomId || call.canStartCall !== canStartCall || call.canStartBrowser !== canStartBrowser) {
    setCall(new BrowserCall(roomId, canStartCall, canStartBrowser));
  }
  const state = useSyncExternalStore(call.subscribe, call.getSnapshot, call.getSnapshot);
  const intent = useContext(ScreeningIntent);
  const [videosHidden, setVideosHidden] = useState(false);
  const [minimized, setMinimized] = useState<string[]>([]);
  const [featuredId, setFeaturedId] = useState<string>();
  const layoutRef = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(false);
  const rosterId = useId();
  useEffect(() => {
    const layout = layoutRef.current;
    if (!layout) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setStacked(entry.contentRect.width < 440);
    });
    observer.observe(layout);
    return () => observer.disconnect();
  }, []);
  useEffect(() => call.watch(), [call]);
  useEffect(() => {
    if (!intent || intent.roomId !== roomId) return;
    intent.consume();
    void call.connect(intent.action);
  }, [call, intent, roomId]);

  const { phase, active, error, video, audio } = state;
  const joined = phase === "connected" || phase === "reconnecting";
  const idle = phase === "idle";
  const waitingForHost = !canStartCall && active === false;
  const Microphone = state.microphone ? MicrophoneIcon : MicrophoneOffIcon;
  const Camera = state.camera ? VideocameraIcon : VideocameraOffIcon;
  const visibleTiles = state.cameras.filter(tile => !minimized.includes(tile.id));
  const featured = visibleTiles.find(tile => tile.id === featuredId);
  const minimizedTiles = state.cameras.filter(tile => minimized.includes(tile.id));
  const orderedTiles = [...(featured ? [featured, ...visibleTiles.filter(tile => tile !== featured)] : visibleTiles), ...minimizedTiles];
  const tileHeight = 1 + minimizedTiles.length / (2 * Math.max(1, state.cameras.length));
  const showPeople = joined && !videosHidden;
  const status = {
    idle: waitingForHost ? "Waiting for a room host to start the screening." : active ? "A screening is in progress." : "Ready to screen",
    connecting: "Connecting to LiveKit…",
    connected: "Waiting for a browser stream.",
    reconnecting: "Reconnecting to LiveKit…",
    leaving: "Leaving the call…",
  }[phase];

  return <BrowserPane label="Live room" live>
    <Resizable ref={layoutRef} orientation={stacked ? "vertical" : "horizontal"} className="screening-layout" onLayoutCommit={layout => {
      if (showPeople && layout.length === 2 && layout[1] === 0) setVideosHidden(true);
    }}>
      <ResizablePanel className="screening-stage" minSize={showPeople ? 20 : undefined}>
        {joined && video ? <Video track={video} label="Shared browser video" controlled
          onInput={phase === "connected" && call.canStartBrowser && state.browserInputIdentity ? call.sendBrowserInput : undefined} />
          : <div className="screening-empty" aria-busy={phase === "connecting" || phase === "leaving"}>
            <MonitorIcon size={28} aria-hidden="true" />
            <p role="status">{status}</p>
            {idle && <Button className="stream-btn stream-primary" onClick={() => void call.connect()} disabled={waitingForHost}>
              {active || !canStartCall ? "Join call" : "Start call"}
            </Button>}
            {joined && phase === "connected" && call.canStartBrowser && !state.browserOnline && <Button
              className="stream-btn stream-primary" onClick={call.startBrowser} disabled={state.browserStarted}>
              {state.browserStarted ? "Browser starting…" : "Start browser"}
            </Button>}
          </div>}
        {joined && audio.map(({ id, track }) => <Audio key={id} track={track} />)}
        {error && <p className="screening-error" role="alert">{error}</p>}
        <div className="screening-actions">
          {joined && state.audioBlocked && audio.length > 0 && <Button className="stream-btn" onClick={call.enableAudio}>
            <VolumeLoudIcon size={14} aria-hidden="true" />Enable audio
          </Button>}
          {joined && (state.sharing || navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function") &&
            <Button className="stream-btn" disabled={phase !== "connected"} onClick={call.toggleShare}>
              {state.sharing ? "Stop sharing" : "Share tab"}
            </Button>}
          {joined && <IconTooltipButton className="stream-icon" aria-label={videosHidden ? "Restore all videos" : "Hide all videos"}
            aria-expanded={!videosHidden} aria-controls={showPeople ? rosterId : undefined} onClick={() => setVideosHidden(!videosHidden)}>
            <SidebarMinimalisticIcon size={15} aria-hidden="true" />
          </IconTooltipButton>}
          {joined && <IconTooltipButton className="stream-icon screening-leave" aria-label="Leave call" onClick={() => void call.leave()}>
            <EndCallIcon size={16} aria-hidden="true" />
          </IconTooltipButton>}
          {chat}
        </div>
      </ResizablePanel>
      {showPeople && <>
        <ResizableHandle className="screening-divider" aria-label="Resize participant videos"><span /></ResizableHandle>
        <ResizablePanel id={rosterId} className="screening-roster" defaultSize={stacked ? "145px" : "200px"}
          minSize={stacked ? "100px" : "150px"} maxSize={stacked ? "280px" : "420px"} collapsible>
          <aside aria-label="Call participants">
            <h2>People <span>{state.cameras.length.toLocaleString()}</span></h2>
            <div className="screening-people" style={{ "--screening-tile-height": tileHeight } as CSSProperties}>
              {orderedTiles.map(tile => {
                const collapsed = minimized.includes(tile.id);
                const local = tile.name === "You" && tile.id === state.cameras[0].id;
                const isFeatured = tile.id === featuredId;
                const Resize = isFeatured ? MinimizeIcon : MaximizeIcon;
                const Collapse = collapsed ? AddIcon : MinusIcon;
                return <article key={tile.id} className="screening-person" data-collapsed={collapsed || undefined}
                  data-featured={isFeatured || undefined} aria-label={tile.name}>
                  {!collapsed && (tile.video ? <Video track={tile.video} label={tile.name + " camera"} />
                    : <span className="screening-initials" aria-hidden="true">{participantInitials(tile.name)}</span>)}
                  <span className="screening-name">{tile.name}{!tile.video && !collapsed && " · Camera off"}</span>
                  <div className="screening-person-actions">
                    {local && <>
                      <IconTooltipButton className="stream-icon" disabled={phase !== "connected"}
                        aria-label={state.microphone ? "Mute mic" : "Unmute mic"} onClick={() => call.toggleDevice("microphone")}>
                        <Microphone size={15} aria-hidden="true" />
                      </IconTooltipButton>
                      <IconTooltipButton className="stream-icon" disabled={phase !== "connected"}
                        aria-label={state.camera ? "Turn camera off" : "Turn camera on"} onClick={() => call.toggleDevice("camera")}>
                        <Camera size={15} aria-hidden="true" />
                      </IconTooltipButton>
                    </>}
                    {!collapsed && <IconTooltipButton className="stream-icon" aria-label={(isFeatured ? "Reduce " : "Enlarge ") + tile.name + " video"}
                      onClick={() => setFeaturedId(isFeatured ? undefined : tile.id)}>
                      <Resize size={14} aria-hidden="true" />
                    </IconTooltipButton>}
                    <IconTooltipButton className="stream-icon" aria-label={(collapsed ? "Restore " : "Minimize ") + tile.name + " video"}
                      onClick={() => setMinimized(previous => collapsed ? previous.filter(id => id !== tile.id) : [...previous, tile.id])}>
                      <Collapse size={14} aria-hidden="true" />
                    </IconTooltipButton>
                  </div>
                </article>;
              })}
            </div>
          </aside>
        </ResizablePanel>
      </>}
    </Resizable>
  </BrowserPane>;
}

export function BrowserPane({ label, children, live = false }: { label: string; children: ReactNode; live?: boolean }) {
  const pane = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");
  useEffect(() => {
    setCanExpand(
      Boolean(
        document.fullscreenEnabled &&
        pane.current &&
        pane.current.requestFullscreen,
      ),
    );
    const change = () =>
      setFullscreen(document.fullscreenElement === pane.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  async function expand() {
    setFullscreenError("");
    try {
      if (fullscreen) await document.exitFullscreen();
      else if (pane.current) await pane.current.requestFullscreen();
    } catch {
      setFullscreenError("Fullscreen is unavailable here.");
    }
  }
  return (
    <section
      className="stream-pane flex flex-col [container-type:inline-size] min-w-0 min-h-0 h-full overflow-hidden
        [color:var(--text)] [background:var(--workbench)] [border:1px_solid_var(--rim)]
        rounded-[var(--room-radius)] text-[13px] [&_:is(.stream-btn,.stream-icon)]:[flex:none] [&_:is(.stream-btn,.stream-icon)]:inline-flex
        [&_:is(.stream-btn,.stream-icon)]:items-center [&_:is(.stream-btn,.stream-icon)]:justify-center
        [&_:is(.stream-btn,.stream-icon)]:rounded-[var(--room-radius)]
        [&_:is(.stream-btn,.stream-icon)]:[box-shadow:none] [&_:is(.stream-btn,.stream-icon)]:min-h-[26px]
        [&_:is(.stream-btn,.stream-icon)]:cursor-pointer [&_:is(.stream-btn,.stream-icon)]:text-[12px]
        [&_.stream-icon]:[border:1px_solid_transparent] [&_.stream-icon]:[color:var(--text)]
        [&_.stream-icon]:[background:transparent] [&_.stream-icon]:p-0 [&_.stream-icon]:w-[26px]
        [&_.stream-btn]:[border:1px_solid_transparent] [&_.stream-btn]:[color:var(--text)] [&_.stream-btn]:[background:transparent]
        [&_.stream-btn]:p-[2px_8px] [&_.stream-btn]:gap-1 [&_.stream-btn]:[border-color:var(--rim)]
        [&_.stream-primary]:[background:var(--accent)] [&_.stream-primary]:[color:#281b29]
        [&_.stream-primary]:[border-color:transparent] [&_button:disabled]:opacity-40
        [&_button:disabled]:cursor-default [&_button:focus-visible]:[outline:2px_solid_var(--text)]
        [&_button:focus-visible]:[outline-offset:1px]
        [@media(hover:hover)]:[&_button:not(:disabled):hover]:[background:color-mix(in_srgb,_var(--workbench)_78%,_var(--secondary))]
        [@media(hover:hover)]:[&_.stream-primary:not(:disabled):hover]:[background:color-mix(in_srgb,_var(--accent)_85%,_white)]
        [&:fullscreen]:w-full [&:fullscreen]:h-full [&:fullscreen]:[border:0] [&:fullscreen]:rounded-none"
      data-live-screening={live || undefined}
      ref={pane}
      aria-label="Browser stream"
    >
      {!live && <header
        className="stream-head min-w-0 flex [flex:none] items-center gap-2 p-[5px_10px] min-h-[35px]
        [border-bottom:1px_solid_var(--rim)]"
      >
        <span className="stream-heading flex min-w-0 items-center gap-[6px] font-[650] [&_svg]:[flex:none]">
          <MonitorIcon size={17} />
          Browser stream
        </span>
        <span className="stream-tag [margin-left:auto] [color:var(--muted)] text-[11px]">
          {label}
        </span>
        {canExpand && (
          <Button
            className="stream-icon"
            aria-label={
              fullscreen ? "Exit fullscreen" : "Expand browser stream"
            }
            onClick={expand}
          >
            <FullScreenIcon size={15} />
          </Button>
        )}
      </header>}
      {live && canExpand && <IconTooltipButton className="stream-icon screening-fullscreen"
        aria-label={fullscreen ? "Exit fullscreen" : "Expand browser stream"} onClick={expand}>
        <FullScreenIcon size={15} aria-hidden="true" />
      </IconTooltipButton>}
      {children}
      {fullscreenError && (
        <p
          className="stream-error m-0 p-[4px_10px] [color:var(--text)] text-[12px] [border-top:1px_solid_var(--rim)]"
          role="alert"
        >
          {fullscreenError}
        </p>
      )}
    </section>
  );
}
