"""Exercise the built helper on a new, disposable Xvfb server only."""
import ctypes as c
import os
from pathlib import Path
import select
import shutil
import socket
import subprocess as sp
import tempfile
import unittest


def line(pipe):
    if not select.select([pipe], [], [], 8)[0]:
        raise TimeoutError("X fixture did not become ready")
    return pipe.readline().strip()


class DisplayTest(unittest.TestCase):
    def setUp(self):
        # -displayfd chooses an unused display and signals after X is ready.
        server = sp.Popen(["Xvfb", "-displayfd", "1", "-nolisten", "tcp", "-noreset",
                           "-screen", "0", "1920x1920x24"], stdout=sp.PIPE)
        self.addCleanup(server.stdout.close)
        self.addCleanup(server.wait, 5)
        self.addCleanup(server.terminate)
        self.env = dict(os.environ, DISPLAY=f":{int(line(server.stdout))}")
        self.env.pop("BROWSER_PID", None)
        self.run_x("resize-display", 1920, 1080)
        self.env["BROWSER_PID"] = str(os.getpid())

        self.x = x = c.CDLL("libX11.so.6")
        x.XOpenDisplay.restype = c.c_void_p
        d = self.display = c.c_void_p(x.XOpenDisplay(self.env["DISPLAY"].encode()))
        self.assertTrue(d)
        self.addCleanup(x.XCloseDisplay, d)
        x.XDefaultRootWindow.restype = x.XCreateSimpleWindow.restype = c.c_ulong
        root = c.c_ulong(x.XDefaultRootWindow(d))
        self.window = c.c_ulong(x.XCreateSimpleWindow(d, root, 17, 28, 640, 480, 0, 0, 0))
        atom = x.XInternAtom(d, b"_NET_WM_PID", 0)
        x.XChangeProperty(d, self.window, atom, 6, 32, 0, c.byref(c.c_ulong(os.getpid())), 1)
        self.show(b"chromium")

    def show(self, name):
        hint = (c.c_char_p * 2)(name, name)
        self.x.XSetClassHint(self.display, self.window, c.byref(hint))
        self.x.XMapWindow(self.display, self.window)
        self.x.XSync(self.display, 0)

    def run_x(self, *args, succeeds=True):
        result = sp.run(list(map(str, args)), env=self.env, stdout=sp.PIPE, text=True, timeout=8)
        self.assertEqual(result.returncode, 0 if succeeds else 1, args)
        return result.stdout.strip()

    def geometry(self, w, h):
        self.assertEqual(self.run_x("xdotool", "getdisplaygeometry"), f"{w} {h}")
        frame = self.run_x("xdotool", "getwindowgeometry", "--shell", self.window.value)
        self.assertIn(f"X=0\nY=0\nWIDTH={w}\nHEIGHT={h}\n", frame)

    def test_persistent_keys(self):
        x, d = self.x, self.display
        other = c.c_ulong(x.XCreateSimpleWindow(d, c.c_ulong(x.XDefaultRootWindow(d)),
                                                700, 20, 240, 120, 0, 0, 0))
        x.XMapWindow(d, other)
        press = c.c_long(1)  # KeyPressMask

        def focus(window):
            x.XSelectInput(d, window, press)
            x.XSetInputFocus(d, window, 0, 0)
            x.XSync(d, 0)

        def typed(window):
            event = (c.c_long * 24)()  # XEvent
            text = c.create_string_buffer(16)
            result = bytearray()
            while x.XCheckWindowEvent(d, window, press, c.byref(event)):
                n = x.XLookupString(c.byref(event), text, len(text), None, None)
                result.extend(text.raw[:n])
            return result

        def held():
            keys = c.create_string_buffer(32)
            x.XQueryKeymap(d, keys)
            return keys.raw

        parent, child = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
        env = {k: v for k, v in self.env.items() if k != "LANG" and not k.startswith("LC_")}
        with parent, child, sp.Popen(["xkeys"], env=env, stdin=child, stdout=child) as job:
            child.close()
            parent.settimeout(3)

            def send(packet, ack=b"1"):
                self.assertEqual(parent.send(packet), len(packet))
                self.assertEqual(parent.recv(2), ack)

            try:
                focus(self.window)
                initial = held()
                send(b"ta")
                send(b"kshift+b")
                send(b"dshift")
                shifted = held()
                self.assertNotEqual(shifted, initial)
                send(b"tc")
                self.assertEqual(held(), shifted)
                send(b"ushift")
                self.assertEqual(held(), initial)
                focus(other)
                send(b"kReturn")
                send(b"dctrl")
                self.assertNotEqual(held(), initial)
                send(b"r")
                self.assertEqual(held(), initial)
                send(b"td")
                self.assertEqual(typed(self.window), b"aBc")
                self.assertEqual(typed(other), b"\rd")
                send(b"tbad\0tail", b"0")
                self.assertEqual(typed(other), b"")
                send("té".encode())
                send(b"dalt")
                self.assertNotEqual(held(), initial)
                parent.close()
                self.assertEqual(job.wait(3), 0)
                self.assertEqual(held(), initial)
            finally:
                if job.poll() is None:
                    job.kill()

    def test_ownership_and_fit(self):
        self.run_x("resize-display", 750, 402, "--fit-only", succeeds=False)
        self.env["BROWSER_PID"] = "999999"
        self.run_x("resize-display", 750, 402, succeeds=False)
        self.env["BROWSER_PID"] = str(os.getpid())
        self.x.XUnmapWindow(self.display, self.window)
        self.x.XSync(self.display, 0)
        self.run_x("resize-display", 750, 402, succeeds=False)
        self.show(b"unrelated")
        self.run_x("resize-display", 750, 402, succeeds=False)
        self.show(b"Google-chrome")
        self.run_x("resize-display", 1920, 1080, "--fit-only")
        self.geometry(1920, 1080)

    def test_interrupted_switch_and_restore(self):
        # Simulate interruption after mode creation, then failure after attachment.
        self.run_x("xrandr", "--newmode", "shiba-750x402", "18.09", *([750]*4), *([402]*4))
        with tempfile.TemporaryDirectory() as tmp:
            original = self.env["PATH"]
            self.env["REAL_XRANDR"] = shutil.which("xrandr")
            self.env["PATH"] = tmp + ":" + original
            shim = Path(tmp) / "xrandr"
            shim.write_text("#!/bin/sh\nexit 1\n")
            shim.chmod(0o700)
            self.run_x("resize-display", 750, 402, succeeds=False)
            self.assertEqual(self.run_x("xdotool", "getdisplaygeometry"), "1920 1080")
            # Hold the child after the real switch and kill our helper, as Go does.
            shim.write_text('#!/bin/sh\n"$REAL_XRANDR" "$@" || exit 1\necho switched\nread done\n')
            with sp.Popen(["resize-display", "750", "402"], env=self.env,
                          stdin=sp.PIPE, stdout=sp.PIPE) as job:
                try:
                    self.assertEqual(line(job.stdout), b"switched")
                finally:
                    job.kill()
            self.env["PATH"] = original
        self.run_x("resize-display", 750, 402, "--fit-only")
        self.geometry(750, 402)
        for size in [(1920, 1080), (1080, 1920), (390, 240), (1920, 1080)]:
            self.run_x("resize-display", *size)
            self.geometry(*size)
            self.assertEqual(self.run_x("xrandr", "--current").count("shiba-"), 1)


if __name__ == "__main__":
    unittest.main()
