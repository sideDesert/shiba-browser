import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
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
import { createResizableController, Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { IconTooltipButton } from "../../../shared/ui/icon-tooltip-button";
import { participantInitials } from "../../cinema/cinema-data";
import { CinemaTitlebar, ScreeningIntent } from "../screening-intent";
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
  const [roster] = useState(createResizableController);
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
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      intent.consume();
      void call.connect(intent.action);
    });
    return () => { cancelled = true; };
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
  const peopleToggle = joined && <IconTooltipButton data-variant="ghost" className="shiba-button shiba-icon-button" tooltipSide="bottom"
    aria-label={videosHidden ? "Restore all videos" : "Hide all videos"} aria-expanded={!videosHidden} aria-controls={rosterId}
    onClick={() => roster.isCollapsed(rosterId) ? roster.expand(rosterId) : roster.collapse(rosterId)}>
    <SidebarMinimalisticIcon size={15} aria-hidden="true" />
  </IconTooltipButton>;
  const status = {
    idle: waitingForHost ? "Waiting for a room host to start the screening." : active ? "A screening is in progress." : "Ready to screen",
    connecting: "Connecting to LiveKit…",
    connected: "Waiting for a browser stream.",
    reconnecting: "Reconnecting to LiveKit…",
    leaving: "Leaving the call…",
  }[phase];

  return <BrowserPane label="Live room" live titleAction={peopleToggle}>
    <Resizable ref={layoutRef} orientation={stacked ? "vertical" : "horizontal"} className="screening-layout" controller={roster} onLayoutChange={layout => {
      setVideosHidden(layout.length === 2 && layout[1] === 0);
    }}>
      <ResizablePanel className="screening-stage" minSize={joined ? 20 : undefined}>
        {joined && video ? <Video track={video} label="Shared browser video" controlled
          onInput={phase === "connected" && call.canStartBrowser && state.browserInputIdentity ? call.sendBrowserInput : undefined} />
          : <div className="screening-empty" aria-busy={phase === "connecting" || phase === "leaving"}>
            <MonitorIcon size={28} aria-hidden="true" />
            <p role="status">{status}</p>
            {idle && <Button className="shiba-button" data-variant="primary" onClick={() => void call.connect()} disabled={waitingForHost}>
              {active || !canStartCall ? "Join call" : "Start call"}
            </Button>}
            {joined && phase === "connected" && call.canStartBrowser && !state.browserOnline && <Button
              className="shiba-button" data-variant="primary" onClick={call.startBrowser} disabled={state.browserStarted || state.browserBusy}>
              {state.browserStarted ? "Browser starting…" : "Start browser"}
            </Button>}
          </div>}
        {joined && audio.map(({ id, track }) => <Audio key={id} track={track} />)}
        {error && <p className="screening-error" role="alert">{error}</p>}
        <div className="screening-actions">
          {joined && state.audioBlocked && audio.length > 0 && <Button className="shiba-button" data-variant="ghost" onClick={call.enableAudio}>
            <VolumeLoudIcon size={14} aria-hidden="true" />Enable audio
          </Button>}
          {joined && (state.sharing || navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function") &&
            <Button className="shiba-button" data-variant="ghost" disabled={phase !== "connected"} onClick={call.toggleShare}>
              {state.sharing ? "Stop sharing" : "Share tab"}
            </Button>}
          {joined && call.canStartBrowser && (state.browserOnline || state.browserStarted) &&
            <Button className="shiba-button" data-variant="ghost" disabled={phase !== "connected" || state.browserBusy} onClick={call.stopBrowser}>Stop browser</Button>}
          {joined && call.canStartBrowser && state.browserInputIdentity &&
            <Button className="shiba-button" data-variant="ghost" disabled={phase !== "connected"} aria-label="Send Escape to shared browser"
              onClick={() => call.sendBrowserInput({ type: "key_press", data: { key: "Escape", mod: [] } })}>Esc</Button>}
          {joined && <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" data-tone="danger" aria-label="Leave call" onClick={() => void call.leave()}>
            <EndCallIcon size={16} aria-hidden="true" />
          </IconTooltipButton>}
          {chat}
        </div>
      </ResizablePanel>
      {joined && <>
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
                      <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" disabled={phase !== "connected"}
                        aria-label={state.microphone ? "Mute mic" : "Unmute mic"} onClick={() => call.toggleDevice("microphone")}>
                        <Microphone size={15} aria-hidden="true" />
                      </IconTooltipButton>
                      <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" disabled={phase !== "connected"}
                        aria-label={state.camera ? "Turn camera off" : "Turn camera on"} onClick={() => call.toggleDevice("camera")}>
                        <Camera size={15} aria-hidden="true" />
                      </IconTooltipButton>
                    </>}
                    {!collapsed && <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" aria-label={(isFeatured ? "Reduce " : "Enlarge ") + tile.name + " video"}
                      onClick={() => setFeaturedId(isFeatured ? undefined : tile.id)}>
                      <Resize size={14} aria-hidden="true" />
                    </IconTooltipButton>}
                    <IconTooltipButton className="shiba-button shiba-icon-button" data-variant="ghost" aria-label={(collapsed ? "Restore " : "Minimize ") + tile.name + " video"}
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

export function BrowserPane({ label, children, live = false, titleAction }: { label: string; children: ReactNode; live?: boolean; titleAction?: ReactNode }) {
  const titlebar = useContext(CinemaTitlebar);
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
  const titleControls = <>
    {titleAction}
    {canExpand && <IconTooltipButton data-variant="ghost" className="shiba-button shiba-icon-button" tooltipSide="bottom"
      aria-label={fullscreen ? "Exit fullscreen" : "Expand browser stream"} onClick={expand}>
      {fullscreen ? <MinimizeIcon size={15} aria-hidden="true" /> : <FullScreenIcon size={15} aria-hidden="true" />}
    </IconTooltipButton>}
  </>;
  return (
    <section
      className="stream-pane flex flex-col [container-type:inline-size] min-w-0 min-h-0 h-full overflow-hidden
        [color:var(--text)] [background:var(--workbench)] [border:1px_solid_var(--rim)]
        rounded-[var(--room-radius)] text-[13px]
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
            className="shiba-button shiba-icon-button" data-variant="ghost"
            aria-label={
              fullscreen ? "Exit fullscreen" : "Expand browser stream"
            }
            onClick={expand}
          >
            <FullScreenIcon size={15} />
          </Button>
        )}
      </header>}
      {live && !fullscreen && titlebar && createPortal(titleControls, titlebar)}
      {live && fullscreen && <header className="screening-fullscreen-title">
        <span>Cinema</span><div className="window-titlebar-actions">{titleControls}</div>
      </header>}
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
