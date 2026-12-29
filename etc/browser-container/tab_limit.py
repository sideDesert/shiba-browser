"""Limit top-level pages across all windows of one shared browser."""

import json
import os
import sys

MAX_TABS = 3


def enforce(events, send, tabs=None):
    if tabs is None:
        tabs = set()
    closing = set()
    send("Target.setDiscoverTargets", discover=True, filter=[{"type": "page"}])
    for event in events:
        if "error" in event and event["id"] == 1:
            raise RuntimeError("Chrome rejected tab management command")
        method = event.get("method")
        params = event.get("params", {})
        if method == "Target.targetCrashed" and params.get("targetId") in tabs:
            print("worker_event component=renderer reason=crashed", file=sys.stderr, flush=True)
        elif method == "Target.targetDestroyed":
            tabs.discard(params["targetId"])
            closing.discard(params["targetId"])
        elif method in ("Target.targetCreated", "Target.targetInfoChanged"):
            info = params["targetInfo"]
            target = info["targetId"]
            if info["type"] != "page" or info.get("subtype") or target in closing:
                continue
            if target in tabs:
                continue
            if len(tabs) < MAX_TABS:
                tabs.add(target)
            else:
                closing.add(target)
                send("Target.closeTarget", targetId=target)


def messages(stream):
    # DevTools pipe messages are NUL-delimited and can span multiple reads.
    pending = b""
    while chunk := stream.read1(65536):
        *complete, pending = (pending + chunk).split(b"\0")
        for message in complete:
            yield json.loads(message)


def monitor(reader, writer):
    sequence = 0

    def send(method, **params):
        nonlocal sequence
        sequence += 1
        command = {"id": sequence, "method": method, "params": params}
        print(json.dumps(command), end="\0", file=writer, flush=True)

    import threading
    tabs = set()

    def guard():
        try:
            from tab_guard import serve
            serve(tabs)
        except (ImportError, ValueError, OSError):
            print("worker_event component=tab_guard reason=unavailable", file=sys.stderr, flush=True)

    threading.Thread(target=guard, daemon=True).start()
    enforce(messages(reader), send, tabs)


if __name__ == "__main__":
    # Keep the browser PID used for window resizing and accessibility.
    commands, writer = os.pipe()
    reader, events = os.pipe()
    if os.fork() == 0:
        os.close(commands)
        os.close(events)
        with os.fdopen(reader, "rb") as source, os.fdopen(writer, "w") as sink:
            monitor(source, sink)
    else:
        os.close(writer)
        os.close(reader)
        # Chrome reads commands on fd 3 and writes events on fd 4.
        os.dup2(commands, 3)
        os.set_inheritable(3, True)
        os.dup2(events, 4)
        os.execvp(sys.argv[1], [sys.argv[1], "--remote-debugging-pipe", *sys.argv[2:]])
