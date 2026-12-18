import { useSound } from '../../../shared/audio/use-sound'
import { useQueryClient } from '@tanstack/react-query'
import { createResizableController, SplitPane } from '../../../components/ui/split-pane'
import { toast } from '../../../components/ui/toast'
import { Feedback } from '../../../components/ui/feedback'
import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from '../../../components/ui/button';
import {
  FullScreenIcon, MinimizeIcon,
  SidebarMinimalisticIcon,
  MonitorIcon,
  VolumeLoudIcon, StopCircleIcon,
} from "@solar-icons/react/linear";
import type { Track } from "livekit-client";
import { MobileKeyboard } from "../../browser/mobile-keyboard";
import { ControlPad } from "../../browser/controlpad";
import type { ControlPadInput } from "../../browser/use-control-pad";
import { BrowserCall } from "./browser-call";
import { IconTooltipButton } from "../../../components/ui/icon-tooltip-button";
import { CinemaTitlebar, ScreeningIntent } from "../screening-intent";
import { ParticipantHeading, ScreeningActions, ScreeningPlaceholder } from './screening-controls'
import { ParticipantTile } from "./participant-tile";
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

export function LiveBrowserPane({ roomId, canStartCall, canStartBrowser, chat, chatPanel }: {
  roomId: string; canStartCall: boolean; canStartBrowser: boolean; chat: ReactNode; chatPanel: ReactNode;
}) {
  const client = useQueryClient()
  const playSound = useSound()
  const [call, setCall] = useState(() => new BrowserCall(client, roomId, canStartCall, canStartBrowser, playSound));
  if (call.roomId !== roomId) {
    setCall(new BrowserCall(client, roomId, canStartCall, canStartBrowser, playSound));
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
  useEffect(() => call.updatePermissions(canStartCall, canStartBrowser), [call, canStartCall, canStartBrowser]);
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
  useEffect(() => {
    if (error) toast.error(error, { id: 'screening-' + roomId })
  }, [error, roomId])
  const joined = phase === "connected" || phase === "reconnecting";
  const browserActive = state.browserOnline || state.browserStarted;
  const idle = phase === "idle";
  const waitingForHost = !canStartCall && active === false;
  const visibleTiles = state.cameras.filter(tile => !minimized.includes(tile.id));
  const featured = visibleTiles.find(tile => tile.id === featuredId);
  const minimizedTiles = state.cameras.filter(tile => minimized.includes(tile.id));
  const orderedTiles = [...(featured ? [featured, ...visibleTiles.filter(tile => tile !== featured)] : visibleTiles), ...minimizedTiles];
  const tileHeight = 1 + minimizedTiles.length / (2 * Math.max(1, state.cameras.length));
  const peopleToggle = joined && <IconTooltipButton tooltipSide="bottom"
    aria-label={videosHidden ? "Restore all videos" : "Hide all videos"} aria-expanded={!videosHidden} aria-controls={rosterId}
    onClick={() => roster.isCollapsed(rosterId) ? roster.expand(rosterId) : roster.collapse(rosterId)}>
    <SidebarMinimalisticIcon size={15} aria-hidden="true" />
  </IconTooltipButton>;
  const status = {
    idle: active === null ? (error ? "Screening status unavailable." : "Checking screening…") : waitingForHost ? "Waiting for a room host to start the screening." : active ? "A screening is in progress." : "Ready to screen",
    connecting: "Connecting to LiveKit…",
    connected: state.browserBusy === "stop" ? "Stopping the shared browser…"
      : state.browserStarted && !state.browserOnline ? "Starting the shared browser…" : "Waiting for a browser stream.",
    reconnecting: "Reconnecting to LiveKit…",
    leaving: "Leaving the call…",
  }[phase];

  const stopLabel = state.browserBusy === "stop" ? "Stopping…" : "Stop browser";
  const stopAction = {
    disabled: phase !== "connected" || Boolean(state.browserBusy),
    "aria-busy": state.browserBusy === "stop",
    onClick: call.stopBrowser,
  };
  const checking = idle && active === null && !error;
  const stageBusy = checking || phase === "connecting" || phase === "reconnecting" ||
    phase === "leaving" || Boolean(state.browserBusy) || state.browserStarted && !state.browserOnline;
  return <BrowserPane label="Live room" live titleAction={<>
    {phase === "connected" && <div className="mobile-call-status"><span />In call</div>}
    {peopleToggle}
  </>}>
    <SplitPane dividerLabel="Resize participant videos" ref={layoutRef} orientation={stacked ? "vertical" : "horizontal"} className="screening-layout" controller={roster}
      onLayoutChange={layout => setVideosHidden(layout.length === 2 && layout[1] === 0)}
      primaryClassName="screening-stage" primaryMinSize={joined ? 20 : undefined}
      secondaryClassName="screening-roster" secondaryId={rosterId}
      secondarySize={stacked ? { initial: "145px", min: "100px", max: "280px" } : { initial: "200px", min: "150px", max: "420px" }}
      secondary={joined &&
        <aside aria-label="Call participants">
          <ParticipantHeading count={state.cameras.length.toLocaleString()} />
          <div className="screening-people" style={{ "--screening-tile-height": tileHeight } as CSSProperties}>
            {orderedTiles.map(tile => {
              const collapsed = minimized.includes(tile.id);
              const local = tile.name === "You" && tile.id === state.cameras[0].id;
              const isFeatured = tile.id === featuredId;
              return <ParticipantTile key={tile.id} name={tile.name} className="screening-person" featured={isFeatured} minimized={collapsed}
                deviceIconSize={15} resizeIconSize={14}
                media={tile.video && <Video track={tile.video} label={tile.name + " camera"} />}
                status={!tile.video && !collapsed && " · Camera off"}
                devices={local ? {
                  microphone: state.microphone, camera: state.camera, disabled: phase !== "connected",
                  microphoneLabel: state.microphone ? "Mute mic" : "Unmute mic",
                  onToggleMicrophone: () => call.toggleDevice("microphone"), onToggleCamera: () => call.toggleDevice("camera"),
                } : undefined}
                onToggleFeatured={() => setFeaturedId(isFeatured ? undefined : tile.id)}
                onToggleMinimized={() => setMinimized(previous => collapsed ? previous.filter(id => id !== tile.id) : [...previous, tile.id])}
              />;
            })}
          </div>
        </aside>}
    >
      {joined && video ? <>
        <div className="screening-picture">
          <Video track={video} label="Shared browser video" controlled
            onInput={phase === "connected" && canStartBrowser && state.browserInputIdentity ? call.sendBrowserInput : undefined} />
        </div>
        {(phase === "reconnecting" || state.browserBusy === "stop") &&
          <Feedback size="badge" className="screening-reconnect">{status}</Feedback>}
      </> : <ScreeningPlaceholder className="screening-empty" busy={stageBusy} iconSize={28} status={status}>
          {idle && active !== null && !waitingForHost && <Button variant="primary" onClick={() => void call.connect()}>
            {active ? "Join call" : "Start call"}
          </Button>}
          {joined && phase === "connected" && canStartBrowser && !state.browserOnline && <Button
            variant="primary" onClick={call.startBrowser} disabled={state.browserStarted || Boolean(state.browserBusy)}>
            Start browser
          </Button>}
        </ScreeningPlaceholder>}
      {joined && audio.map(({ id, track }) => <Audio key={id} track={track} />)}
      <ScreeningActions className="screening-actions" iconSize={16} onLeave={joined ? () => void call.leave() : undefined} chat={chat} actions={<>
        {joined && state.audioBlocked && audio.length > 0 && <Button variant="ghost" onClick={call.enableAudio}>
          <VolumeLoudIcon size={14} aria-hidden="true" />Enable audio
        </Button>}
        {joined && (state.sharing || (!browserActive && typeof navigator.mediaDevices?.getDisplayMedia === "function")) &&
          <Button variant="ghost" disabled={phase !== "connected"} onClick={call.toggleShare}>
            {state.sharing ? "Stop sharing" : "Share tab"}
          </Button>}
        {joined && canStartBrowser && browserActive && <>
          <Button variant="ghost" className="screening-stop-label" {...stopAction}>{stopLabel}</Button>
          <IconTooltipButton className="screening-stop-icon" size="mobile-touch" aria-label={stopLabel} {...stopAction}>
            <StopCircleIcon size={18} aria-hidden="true" />
          </IconTooltipButton>
        </>}
        {joined && canStartBrowser && state.browserInputIdentity &&
          <Button variant="ghost" size="mobile-touch" disabled={phase !== "connected"} aria-label="Send Escape to shared browser"
            onClick={() => call.sendBrowserInput({ type: "key_press", data: { key: "Escape", mod: [] } })}>Esc</Button>}
        {joined && phase === "connected" && canStartBrowser && state.browserInputIdentity &&
          <MobileKeyboard key={state.browserInputIdentity} send={call.sendBrowserInput} />}
      </>} />
    </SplitPane>
    {chatPanel}
  </BrowserPane>;
}

export function BrowserPane({ label, children, live = false, titleAction }: { label: string; children: ReactNode; live?: boolean; titleAction?: ReactNode }) {
  const titlebar = useContext(CinemaTitlebar);
  const pane = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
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
    try {
      if (fullscreen) await document.exitFullscreen();
      else if (pane.current) await pane.current.requestFullscreen();
    } catch {
      toast.error("Fullscreen is unavailable here.");
    }
  }
  const titleControls = <>
    {titleAction}
    {canExpand && <IconTooltipButton tooltipSide="bottom"
      aria-label={fullscreen ? "Exit fullscreen" : "Expand browser stream"} onClick={expand}>
      {fullscreen ? <MinimizeIcon size={15} aria-hidden="true" /> : <FullScreenIcon size={15} aria-hidden="true" />}
    </IconTooltipButton>}
  </>;
  return (
    <section
      className="stream-pane flex flex-col [container-type:inline-size] min-w-0 min-h-0 h-full overflow-hidden
        [color:var(--text)] [background:var(--workbench)] [border:1px_solid_var(--rim)]
        rounded-md text-[13px]
        [&:fullscreen]:w-full [&:fullscreen]:h-full [&:fullscreen]:[border:0] [&:fullscreen]:rounded-(--radius-none)"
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
            iconOnly variant="ghost"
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
    </section>
  );
}
