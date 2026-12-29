#!/bin/bash
set -e

# --------------------------------------------------
# Environment variables (passed from Go app)
# --------------------------------------------------
LIVEKIT_URL="${LIVEKIT_URL:-ws://host.docker.internal:7880}"
LIVEKIT_TOKEN="${LIVEKIT_TOKEN}"
MASTER_IDENTITY="${MASTER_IDENTITY}"

export DISPLAY=:99
WIDTH=1920
HEIGHT=1080
FPS=30
component=credentials
reason=startup_failed
child_status=
cleanup() {
    trap - EXIT TERM INT
    printf 'worker_exit component=%s reason=%s status=%d\n' "$component" "$reason" "${child_status:-$1}" >&2
    for pid in "${INPUT_RETRY_PID:-}" "${INPUT_HANDLER_PID:-}" "${GSTREAMER_PID:-}" "${CHROME_PID:-}"; do
        if [[ -n "$pid" ]]; then
            kill -TERM "$pid" 2>/dev/null || true
        fi
    done
    if [[ -n "${CHROME_PID:-}" ]]; then
        # Give Chrome time to save its profile within the API's 25s pod deletion budget.
        local deadline=$((SECONDS + 10))
        while kill -0 "$CHROME_PID" 2>/dev/null; do
            if (( SECONDS >= deadline )); then
                echo "worker_cleanup component=browser reason=shutdown_timeout" >&2
                kill -KILL "$CHROME_PID" 2>/dev/null || true
                break
            fi
            sleep 0.1
        done
    fi
    if [[ -n "${DBUS_PID:-}" ]]; then
        kill "$DBUS_PID" 2>/dev/null || true
    fi
    if [[ -n "${XVFB_PID:-}" ]]; then
        kill "$XVFB_PID" 2>/dev/null || true
    fi
}
trap 'cleanup "$?"' EXIT
trap 'component=worker; reason=shutdown; exit 0' TERM INT

require_started() {
    if ! kill -0 "$1" 2>/dev/null; then
        child_status=0
        wait "$1" 2>/dev/null || child_status=$?
        reason=early_exit
        exit 1
    fi
}

retry_readiness() {
    if (( SECONDS >= deadline )); then
        reason=readiness_timeout
        exit 1
    fi
    sleep 0.1
}

: "${LIVEKIT_INPUT_TOKEN:?missing input token}" "${LIVEKIT_TOKEN:?missing publisher token}" "${MASTER_IDENTITY:?missing owner}"
export -n LIVEKIT_TOKEN LIVEKIT_INPUT_TOKEN
component=profile
umask 077
if ! python3 /usr/local/lib/shiba/profile_ready.py /data/chromium; then
    reason=profile_unavailable
    if [[ -f /dev/termination-log && -w /dev/termination-log ]]; then
        printf '%s' shiba:profile_unavailable > /dev/termination-log || true
    fi
    exit 1
fi
XDG_RUNTIME_DIR="$(mktemp -d)"
export XDG_RUNTIME_DIR
export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
dbus-daemon --session --address="$DBUS_SESSION_BUS_ADDRESS" --nofork &
DBUS_PID=$!

echo "Starting browser container"

# --------------------------------------------------
# Reserve space for both orientations before selecting the initial mode
# --------------------------------------------------
echo "Starting Xvfb..."
component=xvfb
Xvfb $DISPLAY -screen 0 1920x1920x24 -nolisten tcp +extension GLX +render -noreset &
XVFB_PID=$!
# A running Xvfb can still be initializing. Bound both the probe and the retry window.
deadline=$((SECONDS + 15))
until timeout -k 1 1 xdotool getdisplaygeometry >/dev/null 2>&1; do
    require_started "$XVFB_PID"
    retry_readiness
done
require_started "$XVFB_PID"
component=resize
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
component=audio
echo "Setting up PulseAudio..."
timeout -k 1 5 pulseaudio --start --exit-idle-time=-1 || true
deadline=$((SECONDS + 10))
until timeout -k 1 1 pactl info >/dev/null 2>&1; do
    retry_readiness
done
timeout -k 1 3 pactl load-module module-null-sink sink_name=virtual_speaker sink_properties=device.description="Virtual_Speaker" || true
# Chrome needs the sink selected and pulsesrc needs its monitor to exist.
until timeout -k 1 1 pactl set-default-sink virtual_speaker >/dev/null 2>&1 &&
    timeout -k 1 1 pactl get-source-mute virtual_speaker.monitor >/dev/null 2>&1; do
    retry_readiness
done

# --------------------------------------------------
# Launch the browser (fullscreen, 1920x1080)
# --------------------------------------------------
component=browser
echo "Starting browser..."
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

# Wait for the mapped window used by resize-display, not a page load.
deadline=$((SECONDS + 30))
until timeout -k 1 1 xdotool search --sync --onlyvisible --all --pid "$CHROME_PID" --limit 1 \
    --class '^(google-chrome(-stable)?|chromium)$' >/dev/null 2>&1; do
    require_started "$CHROME_PID"
    retry_readiness
done
require_started "$CHROME_PID"
echo "Browser started"

# --------------------------------------------------
# Start input handler (receives control events via LiveKit data channel)
# --------------------------------------------------
export LIVEKIT_URL MASTER_IDENTITY
input_retries=0
INPUT_RETRY_PID=
start_input() {
    BROWSER_PID="$CHROME_PID" LIVEKIT_TOKEN="$LIVEKIT_INPUT_TOKEN" INPUT_RETRIES="$input_retries" input-handler &
    INPUT_HANDLER_PID=$!
}
start_input

# --------------------------------------------------
# gstreamer-publisher: Xvfb + PulseAudio -> LiveKit
# --------------------------------------------------
echo "Starting gstreamer-publisher..."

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

# Bash 5.2 wait -n can skip children that exited before the wait began.
# Check the known PIDs and wait for each exited child explicitly. A timed
# builtin read on a private pipe avoids repeatedly spawning sleep processes.
exec {idle}<> <(:)
while true; do
    children=("$GSTREAMER_PID" "$CHROME_PID" "$XVFB_PID")
    if [[ -n "$INPUT_HANDLER_PID" ]]; then children+=("$INPUT_HANDLER_PID"); fi
    if [[ -n "$INPUT_RETRY_PID" ]]; then children+=("$INPUT_RETRY_PID"); fi
    status=0
    while true; do
        for exited in "${children[@]}"; do
            if ! kill -0 "$exited" 2>/dev/null; then
                wait "$exited" 2>/dev/null || status=$?
                break 2
            fi
        done
        read -r -t 0.25 -u "$idle" || true
    done
    case "${exited:-unknown}" in
        "$GSTREAMER_PID") component=publisher ;;
        "$CHROME_PID") component=browser ;;
        "$XVFB_PID") component=xvfb ;;
        "$INPUT_RETRY_PID")
            INPUT_RETRY_PID=
            if (( status == 0 )) && kill -0 "$GSTREAMER_PID" 2>/dev/null &&
                kill -0 "$CHROME_PID" 2>/dev/null && kill -0 "$XVFB_PID" 2>/dev/null; then
                start_input
            fi
            continue
            ;;
        "$INPUT_HANDLER_PID")
            # An input-only fault must not end a healthy screening. The helper
            # checks the original grant before rejoining. Never retry a kick,
            # clean shutdown, denied grant, or unclassified nonzero exit.
            INPUT_HANDLER_PID=
            case "$status" in
                75|134|135|136|137|139)
                    if (( input_retries < 2 )); then
                        input_retries=$((input_retries + 1))
                        printf 'worker_event component=input reason=retry status=%d attempt=%d\n' "$status" "$input_retries" >&2
                        sleep "$((2 * input_retries - 1))" &
                        INPUT_RETRY_PID=$!
                        continue
                    fi
                    ;;
            esac
            printf 'worker_event component=input reason=unavailable status=%d\n' "$status" >&2
            unset LIVEKIT_INPUT_TOKEN
            continue
            ;;
        *) component=supervisor ;;
    esac
    reason=exited
    if (( status == 0 )); then reason=clean_exit; fi
    exit "$status"
done
