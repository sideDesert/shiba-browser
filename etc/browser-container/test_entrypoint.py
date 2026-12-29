"""Run the worker shell offline. The timeout wrapper and process lifetimes are real."""

import os
import signal
import subprocess
import tempfile
import unittest
from pathlib import Path


ENTRYPOINT = Path(__file__).resolve().with_name("entrypoint.sh")

# Each background service has its own process. Block healthy stand-ins on a
# private FIFO so their lifetime is controlled by the worker's TERM trap.
STANDIN = r"""#!/bin/bash
set -eu
case ${0##*/} in
    mkdir|pulseaudio) exit 0 ;;
    pactl)
        case "$1" in
            info)
                if [[ ! -f audio_probe ]]; then : > audio_probe; exit 1; fi
                [[ "$FAIL" != audio-timeout ]]
                : > server_ready ;;
            load-module)
                [[ -f server_ready && ! -f loaded ]]
                : > loaded ;;
            set-default-sink)
                [[ -f loaded && "$2" == virtual_speaker && "$FAIL" != sink-timeout ]]
                : > selected ;;
            get-source-mute)
                [[ -f selected && "$2" == virtual_speaker.monitor ]]
                if [[ ! -f monitor_probe ]]; then : > monitor_probe; exit 1; fi
                [[ "$FAIL" != monitor-timeout ]]
                : > audio_ready ;;
            *) exit 99 ;;
        esac
        exit 0 ;;
    mktemp) echo "$PWD"; exit 0 ;;
    dbus-daemon|dbus-send) exit 19 ;;
    Xvfb) role=xvfb ;;
    python3)
        if [[ "$1" == /usr/local/lib/shiba/profile_ready.py ]]; then
            [[ "$2" == /data/chromium && "$FAIL" != profile ]]
            exit
        fi
        role=browser ;;
    gstreamer-publisher) role=publisher ;;
    input-handler) role=input ;;
    xdotool)
        if [[ "$1" == search ]]; then
            [[ -s browser && "$FAIL" != early-browser ]]
            [[ "$*" == "search --sync --onlyvisible --all --pid $(<browser) --limit 1 --class ^(google-chrome(-stable)?|chromium)$" ]]
            if [[ ! -f window_probe ]]; then : > window_probe; exit 1; fi
            [[ "$FAIL" != window-timeout && "$FAIL" != cancel-window ]]
            : > window_ready
            echo 42
            exit 0
        fi
        [[ "$*" == getdisplaygeometry ]]
        if [[ ! -f first_probe ]]; then : > first_probe; exit 1; fi
        [[ -f xvfb && "$FAIL" != timeout && "$FAIL" != early-xvfb ]]
        : > display_ready
        echo "1920 1920"
        exit 0 ;;
    resize-display)
        [[ -f display_ready ]] || exit 43
        : > resized
        exit 0 ;;
    *) exit 99 ;;
esac
if [[ "$FAIL" == shutdown-stuck && "$role" == browser ]]; then trap '' TERM; fi
if [[ "$role" == browser && ! -f audio_ready ]] ||
    [[ "$role" == @(input|publisher) && ! -f window_ready ]]; then
    : > premature
    exit 91
fi
echo "$BASHPID" >> "$role"
if [[ "$role" == input ]]; then
    if [[ "$FAIL" == recover && "$INPUT_RETRIES" == 0 ]]; then exit "$STATUS"; fi
    if [[ "$FAIL" == recover ]]; then : > recovered; fi
    if [[ "$FAIL" == *-backoff ]]; then exit "$STATUS"; fi
fi
if [[ "$FAIL" == "early-$role" ]]; then exit "$STATUS"; fi
if [[ "$FAIL" == "$role" ]]; then
    until [[ -f input && -f publisher ]]; do /bin/sleep 0.01; done
    if [[ "$STATUS" == 137 ]]; then kill -KILL "$BASHPID"; fi
    exit "$STATUS"
fi
read -r <>hold
"""

# Advance Bash's deadlines only at the stalled probe or during cleanup.
DRIVER = r"""
sleep() {
    if [[ -n "${INPUT_HANDLER_PID+x}" && -z "$INPUT_HANDLER_PID" && "$1" != 0.1 ]]; then
        echo "$1" >> delays
        if [[ "$FAIL" == publisher-backoff ]]; then
            # The input failure can win the race with the publisher stand-in's
            # first instruction. Inject its death only once it has started.
            until [[ -s publisher ]]; do /bin/sleep 0.01; done
            kill -TERM "$GSTREAMER_PID"
        fi
        if [[ "$FAIL" == *-backoff ]]; then read -r <>hold; fi
    fi
    if [[ "$FAIL" == timeout || "$FAIL" == "$component-timeout" ||
        ("$FAIL" == @(monitor|sink)-timeout && -f loaded) ||
        ("$FAIL" == window-timeout && -f window_probe) ]]; then
        SECONDS=$((SECONDS + 31))
    fi
    if [[ "$1" == 0.1 ]]; then
        /bin/sleep 0.01
        if [[ "$FAIL" == shutdown-stuck && "$reason" == shutdown ]]; then SECONDS=$((SECONDS + 11)); fi
    fi
}
# Force early exits before the first supervisor check. Once the input
# helper is unavailable, end capture to exercise the normal cleanup path.
if [[ "$FAIL" == early-* || "$FAIL" == input ]]; then
    kill() {
        if [[ "$1" == -0 && -n "${GSTREAMER_PID:-}" && "$2" == "$GSTREAMER_PID" ]]; then
            if [[ -z "$INPUT_HANDLER_PID" && -z "$INPUT_RETRY_PID" && -z "${LIVEKIT_INPUT_TOKEN+x}" ]]; then
                builtin kill -0 "$CHROME_PID" || exit 44
                # Early input failure can beat the publisher stand-in to its
                # first instruction. Let it record the PID we assert below.
                while [[ ! -s publisher ]] && builtin kill -0 "$GSTREAMER_PID" 2>/dev/null; do
                    /bin/sleep 0.01
                done
                builtin kill -TERM "$GSTREAMER_PID"
            elif [[ "$FAIL" == early-* ]]; then
                local pid="$INPUT_HANDLER_PID"
                if [[ "$FAIL" == early-publisher ]]; then pid="$GSTREAMER_PID"; fi
                while builtin kill -0 "$pid" 2>/dev/null; do /bin/sleep 0.01; done
            fi
        fi
        builtin kill "$@"
    }
fi
source "$1"
"""


class WorkerEntrypointTest(unittest.TestCase):
    def check_worker(self, fail, status, code, expected, delays=()):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            os.mkfifo(root / "hold")
            fake = root / "standin"
            fake.write_text(STANDIN)
            fake.chmod(0o700)
            for command in ("mkdir", "mktemp", "pactl", "pulseaudio", "dbus-daemon",
                            "dbus-send", "Xvfb", "xdotool", "resize-display", "python3",
                            "input-handler", "gstreamer-publisher"):
                (root / command).symlink_to(fake)
            (root / "timeout").symlink_to("/usr/bin/timeout")
            env = {key: "private-marker-" + key for key in
                   ("LIVEKIT_TOKEN", "LIVEKIT_INPUT_TOKEN", "MASTER_IDENTITY",
                    "PARTICIPANT_IDENTITY", "ROOM_NAME", "LIVEKIT_URL")}
            script = root / "entrypoint.sh"
            script.write_text(ENTRYPOINT.read_text().replace("/dev/termination-log", str(root / "termination")))
            (root / "termination").touch()
            worker = subprocess.Popen(
                ["/bin/bash", "-c", DRIVER, "test", str(script)],
                cwd=root, env=dict(env, PATH=directory, FAIL=fail, STATUS=str(status)),
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, start_new_session=True,
            )
            try:
                if fail.startswith("shutdown") or fail in ("recover", "cancel-window"):
                    marker = {"shutdown-backoff": "delays", "recover": "recovered",
                              "cancel-window": "window_probe"}.get(fail, "input")
                    required = root / ("browser" if fail == "cancel-window" else "publisher")
                    for _ in range(500):
                        if (root / marker).exists() and required.exists():
                            break
                        try:
                            worker.wait(0.01)
                        except subprocess.TimeoutExpired:
                            continue
                        self.fail("worker stopped before shutdown")
                    self.assertTrue(required.exists())
                    self.assertTrue((root / marker).exists())
                    worker.terminate()
                log, _ = worker.communicate(timeout=10)
            finally:
                if worker.poll() is None:
                    os.killpg(worker.pid, signal.SIGKILL)
                    worker.communicate()
            self.assertEqual(worker.returncode, code, log)
            self.assertNotIn("private-marker", log)
            self.assertNotIn("https://", log)
            self.assertEqual("worker_cleanup component=browser reason=shutdown_timeout" in log,
                             fail == "shutdown-stuck", log)
            self.assertEqual([line for line in log.splitlines() if line.startswith("worker_exit")],
                             ["worker_exit " + expected], log)
            if fail == "profile":
                self.assertEqual((root / "termination").read_text(), "shiba:profile_unavailable")
                for role in ("xvfb", "browser", "input", "publisher"):
                    self.assertFalse((root / role).exists(), log)
                return
            self.assertEqual((root / "termination").read_text(), "")
            self.assertEqual((root / "resized").exists(), fail not in ("timeout", "early-xvfb"))

            self.assertFalse((root / "premature").exists(), log)
            if fail in ("timeout", "early-xvfb", "early-browser", "cancel-window") or fail.endswith("-timeout"):
                for role in ("publisher", "input"):
                    self.assertFalse((root / role).exists(), log)
                if fail.startswith(("audio-", "sink-", "monitor-")):
                    self.assertFalse((root / "browser").exists(), log)
            else:
                for ready in ("audio_ready", "window_ready"):
                    self.assertTrue((root / ready).exists(), log)
            if fail in ("input", "early-input", "recover", "shutdown-backoff", "publisher-backoff"):
                attempts = (root / "input").read_text().splitlines()
                self.assertEqual(len(attempts), 1 if fail.endswith("-backoff") else 1 + len(delays))
                self.assertEqual(len(set(attempts)), len(attempts))
                for role in ("browser", "publisher", "xvfb"):
                    self.assertEqual(len((root / role).read_text().splitlines()), 1)
                path = root / "delays"
                self.assertEqual(tuple(map(int, path.read_text().splitlines())) if path.exists() else (), delays)
                self.assertEqual("reason=unavailable" in log, fail in ("input", "early-input"))

    def test_startup(self):
        self.check_worker("profile", 0, 1, "component=profile reason=profile_unavailable status=1")
        self.check_worker("timeout", 0, 1, "component=xvfb reason=readiness_timeout status=1")
        self.check_worker("early-xvfb", 7, 1, "component=xvfb reason=early_exit status=7")
        self.check_worker("early-browser", 9, 1, "component=browser reason=early_exit status=9")
        self.check_worker("early-browser", 0, 1, "component=browser reason=early_exit status=0")

    def test_readiness_timeout_never_exposes_input_or_capture(self):
        for stage in ("audio", "sink", "monitor", "window"):
            with self.subTest(stage=stage):
                component = "browser" if stage == "window" else "audio"
                self.check_worker(stage + "-timeout", 0, 1, f"component={component} reason=readiness_timeout status=1")

    def test_cancel_during_startup(self):
        self.check_worker("cancel-window", 0, 0, "component=worker reason=shutdown status=0")

    def test_display_retry_then_child_exit(self):
        for role, status in (("browser", 0), ("browser", 137), ("publisher", 21), ("xvfb", 8)):
            with self.subTest(role=role, status=status):
                reason = "clean_exit" if status == 0 else "exited"
                self.check_worker(role, status, status,
                                  f"component={role} reason={reason} status={status}")

    def test_explicit_shutdown(self):
        self.check_worker("shutdown", 0, 0, "component=worker reason=shutdown status=0")
        self.check_worker("shutdown-stuck", 0, 0, "component=worker reason=shutdown status=0")

    def test_child_already_exited_before_wait(self):
        self.check_worker("early-input", 16, 143, "component=publisher reason=exited status=143")
        self.check_worker("early-publisher", 0, 0, "component=publisher reason=clean_exit status=0")

    def test_input_isolation(self):
        for status in (0, 1, 77, 143):
            with self.subTest(status=status):
                self.check_worker("input", status, 143, "component=publisher reason=exited status=143")

    def test_bounded_recovery(self):
        self.check_worker("recover", 75, 0, "component=worker reason=shutdown status=0", (1,))
        for status in (75, 137):
            self.check_worker("input", status, 143, "component=publisher reason=exited status=143", (1, 3))

    def test_backoff_does_not_delay_shutdown_or_restart_input_after_publisher_loss(self):
        self.check_worker("shutdown-backoff", 75, 0, "component=worker reason=shutdown status=0", (1,))
        self.check_worker("publisher-backoff", 75, 143, "component=publisher reason=exited status=143", (1,))
