import io
import unittest
from contextlib import redirect_stderr
from unittest.mock import Mock, call

from tab_limit import enforce, messages


def page(target, method="targetCreated", **extra):
    info = {"type": "page", "targetId": target, **extra}
    return {"method": "Target." + method, "params": {"targetInfo": info}}


class TabLimitTest(unittest.TestCase):
    def test_overflow_preserves_existing_tabs_and_closed_slots_are_reusable(self):
        send = Mock()
        enforce([
            page("a"), page("b"), page("c"), page("a", "targetInfoChanged"),
            page("d"), page("d", "targetInfoChanged"), page("e"),
            {"method": "Target.targetDestroyed", "params": {"targetId": "d"}},
            page("f"),
            {"method": "Target.targetDestroyed", "params": {"targetId": "b"}},
            page("g"), page("h"),
        ], send)
        self.assertEqual(send.call_args_list, [
            call("Target.setDiscoverTargets", discover=True, filter=[{"type": "page"}]),
            *(call("Target.closeTarget", targetId=t) for t in "defh"),
        ])

    def test_prerender_counts_only_after_activation(self):
        send = Mock()
        enforce([
            page("a"), page("b"), page("p", subtype="prerender"),
            page("frame", type="iframe"), page("c"), page("p", "targetInfoChanged"),
        ], send)
        self.assertEqual(send.call_count, 2)
        send.assert_called_with("Target.closeTarget", targetId="p")

    def test_page_crash_reports_only_category_and_preserves_tab_limit(self):
        send = Mock()
        log = io.StringIO()
        with redirect_stderr(log):
            enforce([
                page("private"), page("b"), page("c"),
                {"method": "Target.targetCrashed", "params": {"targetId": "private", "status": "private"}},
                {"method": "Target.targetCrashed", "params": {"targetId": "unknown"}},
                page("d"),
            ], send)
        self.assertEqual(log.getvalue(), "worker_event component=renderer reason=crashed\n")
        send.assert_called_with("Target.closeTarget", targetId="d")

    def test_fragmented_and_combined_pipe_messages(self):
        stream = Mock()
        stream.read1.side_effect = [b'{"id":', b'1}\0{"id":2}\0', b'']
        self.assertEqual(list(messages(stream)), [{"id": 1}, {"id": 2}])
