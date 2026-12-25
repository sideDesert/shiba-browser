import json

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi


def fields():
    state = Atspi.StateType
    match = Atspi.CollectionMatchType
    states = Atspi.StateSet.new([state.EDITABLE, state.ENABLED, state.FOCUSABLE, state.SHOWING, state.VISIBLE])
    rule = Atspi.MatchRule.new(states, match.ALL, None, match.ALL, [], match.ALL, [], match.ALL, False)
    desktop = Atspi.get_desktop(0)
    for index in range(desktop.get_child_count()):
        app = desktop.get_child_at_index(index)
        windows = [app.get_child_at_index(i) for i in range(app.get_child_count())]
        for window in windows:
            if not window.get_state_set().contains(state.ACTIVE):
                continue
            matches = window.get_matches(rule, Atspi.CollectionSortOrder.CANONICAL, 64, True)
            for field in matches:
                rect = field.get_extents(Atspi.CoordType.SCREEN)
                if rect.width > 0 and rect.height > 0:
                    yield [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height]


Atspi.set_timeout(150, 150)
print(json.dumps(list(fields())))
