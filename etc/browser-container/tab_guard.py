"""Veto UI closes before dispatch. DevTools reports tab destruction too late."""
from functools import lru_cache
import os
import socket
import time

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi as A, GLib


def children(node):
    return (node.get_child_at_index(i) for i in range(node.get_child_count()))


def matches(root, role):
    match = A.CollectionMatchType
    rule = A.MatchRule.new(A.StateSet.new([]), match.ALL, {}, match.ALL,
                           [role], match.ANY, [], match.ALL, False)
    return root.get_matches(rule, A.CollectionSortOrder.CANONICAL, 64, True)


@lru_cache(maxsize=3)
def native_strip(frame):
    # A site may render ARIA tabs. Only the native strip has exclusively
    # panel ancestors between it and Chrome's top-level frame.
    for strip in matches(frame, A.Role.PAGE_TAB_LIST):
        parent = strip.get_parent()
        while parent and parent.get_role() == A.Role.PANEL:
            parent = parent.get_parent()
        if parent == frame:
            return strip
    raise ValueError("No native tab strip")


def state(node, flag):
    return node.get_state_set().contains(flag)


def selected(tabs):
    return sum(state(tab, A.StateType.SELECTED) for tab in tabs)


def decide(app, count, action, x, y, on_close=None):
    def closing(n):
        if count <= max(1, n):
            return False
        if on_close:
            on_close()
        return True

    def hit(node):
        if x < 0:
            return state(node, A.StateType.FOCUSED)
        rect = node.get_extents(A.CoordType.SCREEN)
        return rect.x <= x < rect.x + rect.width and rect.y <= y < rect.y + rect.height

    if action in ("window", "tab") and count <= 1:
        return False
    # Avoid walking the accessibility tree for typing or page clicks.
    if app.get_child_count() == 1 and (action in ("exit", "close") or y > 90):
        if app.get_child_at_index(0).get_child_count() == 1:
            return True
    frames = list(children(app))
    frame = next((f for f in reversed(frames) if state(f, A.StateType.ACTIVE)), None)
    if not frame:
        end = 284 if action == "middle" else 270
        return action not in ("tab", "window") and not (0 <= y < 42 and x < end)
    if action not in ("tab", "window"):
        root = frame.get_child_at_index(0)
        if root.get_role() == A.Role.MENU_BAR:
            items = matches(root, A.Role.MENU_ITEM)
            app_menu = items and "Ctrl+T" in items[0].get_name()
            for item in items:
                name = item.get_name()
                if (name == "Exit" or app_menu and item == items[-1]) and (action == "exit" or hit(item)):
                    return False
                if "Ctrl+W" in name and (action == "close" or hit(item)):
                    if count <= 1:
                        return False
                    # The menu owns focus. Closing the selection must
                    # leave a survivor even after Ctrl-clicking every tab.
                    return closing(max(selected(matches(native_strip(f), A.Role.PAGE_TAB))
                                       for f in frames if f != frame))
            return True
        for popup in children(frame):
            if popup.get_role() == A.Role.ALERT:
                for item in matches(popup, A.Role.LIST_ITEM):
                    # The close control is a child at the edge of the row.
                    # Chrome 159 reports a section here, 143 a nested list item.
                    if action == "activate":
                        # Focus belongs to the close action inside its wrapper,
                        # never to the entire row at the same time.
                        if any(hit(n) for c in children(item) for n in (c, *children(c))):
                            return closing(1)
                    elif hit(item) and (action == "middle" or any(hit(c) for c in children(item))):
                        return closing(1)
        if action not in ("middle", "pointer", "activate"):
            return True
        if x >= 0 and y > frame.get_extents(A.CoordType.SCREEN).y + 90:
            return True
    strip = native_strip(frame)
    tabs = matches(strip, A.Role.PAGE_TAB)
    if action == "window":
        return bool(tabs) and closing(len(tabs))
    if action != "tab":
        for tab in tabs:
            if action == "middle" and hit(tab):
                break
            if tab.get_child_count() and hit(tab.get_child_at_index(tab.get_child_count()-1)):
                break
        else:
            return True
    return closing(selected(tabs))


def serve(tabs):
    A.set_timeout(100, 100)
    app = None
    pending = None

    def reserve():
        # Wait for destruction before authorizing another close. A canceled
        # unload dialog or a missed click must not disable future closes.
        nonlocal pending
        pending = (current, time.monotonic() + 1)

    with socket.socket(socket.AF_UNIX, socket.SOCK_SEQPACKET) as listener:
        listener.bind(os.path.join(os.environ["XDG_RUNTIME_DIR"], "tabs.sock"))
        listener.listen()
        while True:
            conn, _ = listener.accept()
            with conn:
                try:
                    conn.settimeout(0.2)
                    action, x, y = conn.recv(64).decode().split()
                    if app is None:
                        app = next(a for a in children(A.get_desktop(0)) if a.get_process_id() == os.getppid())
                    app.clear_cache()
                    current = tabs.copy()
                    waiting = pending and pending[0] == current and time.monotonic() < pending[1]
                    callback = None if action.startswith("down-") else reserve
                    ok = decide(app, 1 if waiting else len(current), action.removeprefix("down-"),
                                int(x), int(y), callback)
                    conn.send(b"1" if ok else b"0")
                except (OSError, GLib.Error, AttributeError, StopIteration, ValueError):
                    pass
