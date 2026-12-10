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
export XDG_RUNTIME_DIR="$(mktemp -d)"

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
# Start virtual display (1920x1080)
# --------------------------------------------------
echo "Starting Xvfb..."
Xvfb $DISPLAY -screen 0 ${WIDTH}x${HEIGHT}x24 -ac +extension GLX +render -noreset &
XVFB_PID=$!
sleep 2

# Verify Xvfb is running
if ! kill -0 $XVFB_PID 2>/dev/null; then
    echo "ERROR: Xvfb failed to start"
    exit 1
fi
echo "Xvfb started on $DISPLAY"

# --------------------------------------------------
# Audio setup (PulseAudio with virtual sink)
# --------------------------------------------------
echo "Setting up PulseAudio..."
pulseaudio --start --exit-idle-time=-1 || true
pactl load-module module-null-sink sink_name=virtual_speaker sink_properties=device.description="Virtual_Speaker" || true
pactl set-default-sink virtual_speaker || true
sleep 1

# --------------------------------------------------
# Launch Chromium (fullscreen, 1920x1080)
# --------------------------------------------------
echo "Starting Chromium..."
chromium \
  --disable-dev-shm-usage \
  --disable-gpu \
  --disable-software-rasterizer \
  --autoplay-policy=no-user-gesture-required \
  --user-data-dir=/tmp/chrome-profile \
  --window-size=${WIDTH},${HEIGHT} \
  --start-maximized \
  https://google.com &
CHROME_PID=$!

# Give Chromium time to render
sleep 5

# Verify Chromium is running
if ! kill -0 $CHROME_PID 2>/dev/null; then
    echo "ERROR: Chromium failed to start"
    exit 1
fi
echo "Chromium started"

# --------------------------------------------------
# Start input handler (receives control events via LiveKit data channel)
# --------------------------------------------------
if [ -n "$MASTER_IDENTITY" ] && [ -n "$LIVEKIT_INPUT_TOKEN" ]; then
    echo "Starting input handler..."
    export DISPLAY=$DISPLAY
    export LIVEKIT_URL="${LIVEKIT_URL}"
    export MASTER_IDENTITY="${MASTER_IDENTITY}"
    LIVEKIT_TOKEN="$LIVEKIT_INPUT_TOKEN" input-handler &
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

# --------------------------------------------------
# Handle shutdown gracefully
# --------------------------------------------------
cleanup() {
    echo ""
    echo "Shutting down..."

    if [ -n "$INPUT_HANDLER_PID" ]; then
        kill $INPUT_HANDLER_PID 2>/dev/null || true
    fi

    if [ -n "$GSTREAMER_PID" ]; then
        kill $GSTREAMER_PID 2>/dev/null || true
    fi

    if [ -n "$CHROME_PID" ]; then
        kill $CHROME_PID 2>/dev/null || true
    fi

    if [ -n "$XVFB_PID" ]; then
        kill $XVFB_PID 2>/dev/null || true
    fi

    echo "Cleanup complete"
    exit 0
}

trap cleanup SIGTERM SIGINT

echo "=========================================="
echo "Browser container ready!"
echo "=========================================="

# Keep the container alive while the publisher is connected.
wait "$GSTREAMER_PID"
