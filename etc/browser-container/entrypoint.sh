#!/bin/bash
set -e

# --------------------------------------------------
# Environment variables (passed from Go app)
# --------------------------------------------------
LIVEKIT_URL="${LIVEKIT_URL:-ws://host.docker.internal:7880}"
LIVEKIT_TOKEN="${LIVEKIT_TOKEN}"
ROOM_NAME="${ROOM_NAME:-default-room}"
PARTICIPANT_IDENTITY="${PARTICIPANT_IDENTITY:-browser-stream}"
MASTER_IDENTITY="${MASTER_IDENTITY}"

DISPLAY=:99
WIDTH=1920
HEIGHT=1080
FPS=30
cleanup() {
    trap - EXIT TERM INT
    for pid in "${INPUT_HANDLER_PID:-}" "${GSTREAMER_PID:-}" "${CHROME_PID:-}"; do
        if [[ -n "$pid" ]]; then
            kill -TERM "$pid" 2>/dev/null || true
        fi
    done
    if [[ -n "${CHROME_PID:-}" ]]; then
        wait "$CHROME_PID" 2>/dev/null || true
    fi
    if [[ -n "${DBUS_PID:-}" ]]; then
        kill "$DBUS_PID" 2>/dev/null || true
    fi
    if [[ -n "${XVFB_PID:-}" ]]; then
        kill "$XVFB_PID" 2>/dev/null || true
    fi
}
trap cleanup EXIT
trap 'exit 0' TERM INT

: "${LIVEKIT_INPUT_TOKEN:?missing input token}" "${LIVEKIT_TOKEN:?missing publisher token}" "${MASTER_IDENTITY:?missing owner}"
export -n LIVEKIT_TOKEN LIVEKIT_INPUT_TOKEN
umask 077
mkdir -p /data/chromium
export XDG_RUNTIME_DIR="$(mktemp -d)"
export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
dbus-daemon --session --address="$DBUS_SESSION_BUS_ADDRESS" --nofork &
DBUS_PID=$!

echo "=========================================="
echo "Starting browser container"
echo "=========================================="
echo "Room: ${ROOM_NAME}"
echo "Participant identity: ${PARTICIPANT_IDENTITY}"
echo "Master identity: ${MASTER_IDENTITY}"
echo "LiveKit URL: ${LIVEKIT_URL}"
echo "Resolution: ${WIDTH}x${HEIGHT}@${FPS}fps"
echo "=========================================="

# --------------------------------------------------
# Reserve space for both orientations before selecting the initial mode
# --------------------------------------------------
echo "Starting Xvfb..."
Xvfb $DISPLAY -screen 0 1920x1920x24 -nolisten tcp +extension GLX +render -noreset &
XVFB_PID=$!
sleep 2

# Verify Xvfb is running
if ! kill -0 $XVFB_PID 2>/dev/null; then
    echo "ERROR: Xvfb failed to start"
    exit 1
fi
resize-display "$WIDTH" "$HEIGHT"
echo "Xvfb started on $DISPLAY"

# Enable the private accessibility bus before Chromium registers its windows.
dbus-send --session --print-reply --reply-timeout=1500 \
    --dest=org.a11y.Bus /org/a11y/bus org.freedesktop.DBus.Properties.Set \
    string:org.a11y.Status string:IsEnabled variant:boolean:true >/dev/null \
    || echo "WARNING: Could not enable browser field detection"

# --------------------------------------------------
# Audio setup (PulseAudio with virtual sink)
# --------------------------------------------------
echo "Setting up PulseAudio..."
pulseaudio --start --exit-idle-time=-1 || true
pactl load-module module-null-sink sink_name=virtual_speaker sink_properties=device.description="Virtual_Speaker" || true
pactl set-default-sink virtual_speaker || true
sleep 1

# --------------------------------------------------
# Launch the browser (fullscreen, 1920x1080)
# --------------------------------------------------
echo "Starting $(shiba-browser --version)..."
python3 /usr/local/lib/shiba/tab_limit.py shiba-browser \
  --no-first-run \
  --no-default-browser-check \
  --disable-dev-shm-usage \
  --disable-gpu \
  --disable-software-rasterizer \
  --force-renderer-accessibility \
  --autoplay-policy=no-user-gesture-required \
  --user-data-dir=/data/chromium \
  --disk-cache-dir=/tmp/chromium-cache \
  --window-size=${WIDTH},${HEIGHT} \
  --window-position=0,0 \
  https://google.com &
CHROME_PID=$!

# Give the browser time to render
sleep 5

# Verify the browser is running
if ! kill -0 $CHROME_PID 2>/dev/null; then
    echo "ERROR: Browser failed to start"
    exit 1
fi
echo "Browser started"

# --------------------------------------------------
# Start input handler (receives control events via LiveKit data channel)
# --------------------------------------------------
if [ -n "$MASTER_IDENTITY" ] && [ -n "$LIVEKIT_INPUT_TOKEN" ]; then
    echo "Starting input handler..."
    export DISPLAY=$DISPLAY
    export LIVEKIT_URL="${LIVEKIT_URL}"
    export MASTER_IDENTITY="${MASTER_IDENTITY}"
    BROWSER_PID="$CHROME_PID" LIVEKIT_TOKEN="$LIVEKIT_INPUT_TOKEN" input-handler &
    INPUT_HANDLER_PID=$!
    echo "Input handler started (PID: $INPUT_HANDLER_PID)"
else
    echo "WARNING: Browser input credentials are missing, input handler disabled"
fi

# --------------------------------------------------
# gstreamer-publisher: Xvfb + PulseAudio -> LiveKit
# --------------------------------------------------
echo "Starting gstreamer-publisher..."

export LIVEKIT_URL="${LIVEKIT_URL}"

gstreamer-publisher --token "${LIVEKIT_TOKEN}" \
    -- \
    ximagesrc display-name=$DISPLAY use-damage=0 show-pointer=false ! \
        video/x-raw,framerate=${FPS}/1 ! \
        videoconvert ! \
        x264enc tune=zerolatency speed-preset=ultrafast bitrate=4000 key-int-max=60 \
    pulsesrc device=virtual_speaker.monitor ! \
        audioconvert ! \
        audioresample ! \
        opusenc bitrate=64000 &

GSTREAMER_PID=$!
echo "gstreamer-publisher started (PID: $GSTREAMER_PID)"

wait -n "$GSTREAMER_PID" "$CHROME_PID" "$INPUT_HANDLER_PID"
