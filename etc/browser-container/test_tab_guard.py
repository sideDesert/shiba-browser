"""Native browser UI decisions without an accessibility bus or page content."""
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

with patch.dict(sys.modules, {"gi": Mock(), "gi.repository": Mock()}):
    import tab_guard as guard

A = guard.A
A.MatchRule.new.side_effect = lambda *args: args[4][0]
R, S = A.Role, A.StateType


class Node:
    def __init__(self, role, *children, states=(), rect=(0, 0, 0, 0), name=""):
        self.role, self.children, self.states, self.name = role, children, states, name
        self.rect = SimpleNamespace(**dict(zip(("x", "y", "width", "height"), rect)))
        for child in children:
            child.parent = self

    def get_matches(self, role, *args):
        return [n for child in self.children for n in [child, *child.get_matches(role)] if n.role == role]

    def get_parent(self):
        return self.parent

    def get_role(self):
        return self.role

    def get_name(self):
        return self.name

    def get_child_count(self):
        return len(self.children)

    def get_child_at_index(self, i):
        return self.children[i]

    def get_extents(self, coord):
        return self.rect

    def get_state_set(self):
        return SimpleNamespace(contains=self.states.__contains__)


def window(*selection, active=True):
    tabs = [Node(R.PAGE_TAB, Node(R.PUSH_BUTTON, rect=(210 + 250 * i, 5, 28, 28)),
                 rect=(250 * i, 0, 250, 40), states=[S.SELECTED] if selected else [])
            for i, selected in enumerate(selection)]
    # An authored ARIA tablist can precede the native strip in the collection.
    page = Node(R.DOCUMENT_WEB, Node(R.PAGE_TAB_LIST, Node(R.PAGE_TAB)))
    return Node(R.FRAME, Node(R.PANEL, page, Node(R.PAGE_TAB_LIST, *tabs)),
                states=[S.ACTIVE] if active else [])


class TabGuardTest(unittest.TestCase):
    def test_one_survivor_and_unrelated_input(self):
        app = Node(R.APPLICATION, window(True))
        for count in (0, 1):
            for action, x, y in [('tab', -1, -1), ('window', -1, -1),
                                 ('middle', 30, 17), ('pointer', 222, 15)]:
                with self.subTest(action=action, count=count):
                    self.assertFalse(guard.decide(app, count, action, x, y))
        self.assertTrue(guard.decide(app, 1, 'pointer', 30, 17))
        self.assertTrue(guard.decide(app, 1, 'middle', 222, 350))
        self.assertTrue(guard.decide(app, 1, 'activate', -1, -1))
        tab, = guard.matches(guard.native_strip(app.children[0]), R.PAGE_TAB)
        tab.children[-1].states = [S.FOCUSED]
        self.assertFalse(guard.decide(app, 1, 'activate', -1, -1))

    def test_selected_tabs_and_other_windows(self):
        app = Node(R.APPLICATION, window(True, False))
        reserve = Mock()
        self.assertTrue(guard.decide(app, 2, 'tab', -1, -1, reserve))
        reserve.assert_called_once_with()
        self.assertTrue(guard.decide(app, 2, 'pointer', 222, 15))
        self.assertFalse(guard.decide(app, 2, 'window', -1, -1))
        both = Node(R.APPLICATION, window(True, True))
        self.assertFalse(guard.decide(both, 2, 'tab', -1, -1))
        two = Node(R.APPLICATION, window(True, active=False), window(True, True))
        self.assertTrue(guard.decide(two, 3, 'window', -1, -1))

    def test_context_menu_focused_close_and_application_exit(self):
        for name, key, count in [('Close Ctrl+W', 'close', 1), ('Exit', 'exit', 2)]:
            item = Node(R.MENU_ITEM, states=[S.FOCUSED], name=name, rect=(130, 368, 300, 29))
            menu = Node(R.FRAME, Node(R.MENU_BAR, item), states=[S.ACTIVE])
            app = Node(R.APPLICATION, window(*([True] * count), active=False), menu)
            self.assertFalse(guard.decide(app, count, 'pointer', 165, 377))
            self.assertFalse(guard.decide(app, count, 'activate', -1, -1))
            self.assertFalse(guard.decide(app, count, key, -1, -1))
            self.assertTrue(guard.decide(app, count, 'pointer', 165, 280))

    def test_tab_search_distinguishes_row_and_close_control(self):
        for role in (R.SECTION, R.LIST_ITEM):
            close = Node(role, rect=(282, 155, 24, 24))
            button = Node(R.SECTION, close, rect=(282, 155, 24, 24))
            row = Node(R.LIST_ITEM, button, rect=(6, 143, 320, 48))
            frame = Node(R.FRAME, window(True).children[0], Node(R.ALERT, row), states=[S.ACTIVE])
            app = Node(R.APPLICATION, frame)
            self.assertTrue(guard.decide(app, 1, "pointer", 144, 167))
            self.assertFalse(guard.decide(app, 1, "middle", 144, 167))
            self.assertFalse(guard.decide(app, 1, "pointer", 294, 167))
            self.assertTrue(guard.decide(app, 2, "pointer", 294, 167))
            row.states = [S.FOCUSED]
            self.assertTrue(guard.decide(app, 1, "activate", -1, -1))
            row.states = []
            close.states = [S.FOCUSED]
            self.assertFalse(guard.decide(app, 1, "activate", -1, -1))
            self.assertTrue(guard.decide(app, 2, "activate", -1, -1))

    def test_chrome_159_strip_offset_without_active_window(self):
        app = Node(R.APPLICATION, window(True, active=False))
        self.assertFalse(guard.decide(app, 1, "pointer", 256, 20))
        self.assertTrue(guard.decide(app, 1, "pointer", 292, 20))
