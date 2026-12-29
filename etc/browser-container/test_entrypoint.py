"""Run the worker shell offline. Only the display probe's timeout is real."""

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
    mkdir|pactl|pulseaudio) exit 0 ;;
    mktemp) echo "$PWD"; exit 0 ;;
    dbus-daemon|dbus-send) exit 19 ;;
    Xvfb) role=xvfb ;;
    python3) role=browser ;;
    gstreamer-publisher) role=publisher ;;
    input-handler) role=input ;;
    xdotool)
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
: > "$role"
if [[ "$FAIL" == "early-$role" ]]; then exit "$STATUS"; fi
if [[ "$FAIL" == "$role" ]]; then
    until [[ -f input && -f publisher ]]; do /bin/sleep 0.01; done
    if [[ "$STATUS" == 137 ]]; then kill -KILL "$BASHPID"; fi
    exit "$STATUS"
fi
read -r <>hold
"""

# Advance Bash's deadlines only in the timeout cases. Synchronize the browser
# startup check with the child instead of relying on machine speed.
DRIVER = r"""
sleep() {
    if [[ "$FAIL" == timeout ]]; then SECONDS=$((SECONDS + 16)); fi
    if [[ "$1" == 0.1 ]]; then
        /bin/sleep 0.01
        if [[ "$FAIL" == shutdown-stuck ]]; then SECONDS=$((SECONDS + 11)); fi
    fi
    if [[ "$1" == 5 ]]; then
        until [[ -f browser ]]; do /bin/sleep 0.01; done
        if [[ "$FAIL" == early-browser ]]; then
            while kill -0 "$CHROME_PID" 2>/dev/null; do /bin/sleep 0.01; done
        fi
    fi
}
# Prove that the shell observes children already dead before wait -n.
if [[ "$FAIL" == early-input || "$FAIL" == early-publisher ]]; then
    wait() {
        if [[ "$1" == -n ]]; then
            local pid="$INPUT_HANDLER_PID"
            if [[ "$FAIL" == early-publisher ]]; then pid="$GSTREAMER_PID"; fi
            while kill -0 "$pid" 2>/dev/null; do /bin/sleep 0.01; done
        fi
        builtin wait "$@"
    }
fi
source "$1"
"""


class WorkerEntrypointTest(unittest.TestCase):
    def check_worker(self, fail, status, code, expected):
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
            worker = subprocess.Popen(
                ["/bin/bash", "-c", DRIVER, "test", str(ENTRYPOINT)],
                cwd=root, env=dict(env, PATH=directory, FAIL=fail, STATUS=str(status)),
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, start_new_session=True,
            )
            try:
                if fail.startswith("shutdown"):
                    for _ in range(500):
                        if (root / "input").exists() and (root / "publisher").exists():
                            break
                        try:
                            worker.wait(0.01)
                        except subprocess.TimeoutExpired:
                            continue
                        self.fail("worker stopped before shutdown")
                    self.assertTrue((root / "publisher").exists())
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
            self.assertEqual((root / "resized").exists(), fail not in ("timeout", "early-xvfb"))

    def test_startup(self):
        self.check_worker("timeout", 0, 1, "component=xvfb reason=readiness_timeout status=1")
        self.check_worker("early-xvfb", 7, 1, "component=xvfb reason=early_exit status=7")
        self.check_worker("early-browser", 9, 1, "component=browser reason=early_exit status=9")
        self.check_worker("early-browser", 0, 1, "component=browser reason=early_exit status=0")

    def test_display_retry_then_child_exit(self):
        for role, status in (("browser", 0), ("browser", 137), ("publisher", 21), ("input", 0), ("xvfb", 8)):
            with self.subTest(role=role, status=status):
                reason = "clean_exit" if status == 0 else "exited"
                self.check_worker(role, status, status,
                                  f"component={role} reason={reason} status={status}")

    def test_explicit_shutdown(self):
        self.check_worker("shutdown", 0, 0, "component=worker reason=shutdown status=0")
        self.check_worker("shutdown-stuck", 0, 0, "component=worker reason=shutdown status=0")

    def test_child_already_exited_before_wait(self):
        self.check_worker("early-input", 16, 16, "component=input reason=exited status=16")
        self.check_worker("early-publisher", 0, 0, "component=publisher reason=clean_exit status=0")
