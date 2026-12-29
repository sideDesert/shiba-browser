import contextlib
import datetime as dt
import io
import json
import subprocess
import unittest
from unittest.mock import patch

import browser_pod_timing as timing


def row(**updates):
    values = dict(
        creation='2026-01-01T12:00:00Z', phase='Running', scheduled='True',
        assigned='2026-01-01T12:00:02Z', why='', ready='True',
        sandbox='2026-01-01T12:00:21Z', running='2026-01-01T12:00:42Z', ended='', wait='',
    )
    values.update(updates)
    return '\t'.join(values.values())


class TimingTest(unittest.TestCase):
    def snapshot(self, **fields):
        now = dt.datetime.fromisoformat('2026-01-01T12:01:00+00:00')
        return timing.summarize(row(**fields), now)[1]

    def test_boundaries(self):
        self.assertEqual(self.snapshot(), {
            'state': 'Running', 'scheduling_s': 2, 'scheduled_to_sandbox_s': 19,
            'sandbox_to_worker_s': 21, 'scheduled_to_worker_s': 40,
            'created_to_worker_s': 42, 'pending_s': None,
        })
        for fields in [dict(ready='', sandbox=''), dict(ready='False'),
                       dict(sandbox='2026-01-01T12:00:54Z')]:
            data = self.snapshot(phase='Failed', running='', ended='2026-01-01T12:00:24Z', **fields)
            self.assertIsNone(data['sandbox_to_worker_s'])
            self.assertIsNone(data['scheduled_to_sandbox_s'])
            self.assertEqual(data['created_to_worker_s'], 24)

    def test_pending_and_clock_skew(self):
        data = self.snapshot(phase='Pending', scheduled='False', why='Unschedulable', running='', ready='')
        self.assertEqual(data['pending_s'], 60)
        self.assertEqual(data['state'], 'Unschedulable')
        self.assertIsNone(data['scheduling_s'])
        self.assertIsNone(data['created_to_worker_s'])
        for reason in ('ImagePullBackOff', 'CreateContainerConfigError'):
            pending = self.snapshot(phase='Pending', running='', wait=reason, creation='2026-01-01T12:02:00Z')
            self.assertEqual(pending['state'], reason)
            self.assertIsNone(pending['pending_s'])

    @patch.object(subprocess, 'run')
    def test_get_only_projected_fields_and_never_echo_untrusted_strings(self, run):
        private = 'do-not-echo'
        run.return_value.stdout = row(phase=private) + '\n' + row(
            creation='2026-01-01T12:00:01Z', phase='Pending', running='', wait=private, why=private)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            timing.main()
        self.assertEqual([x['state'] for x in json.loads(out.getvalue())], ['Pending', 'Unknown'])
        self.assertNotIn(private, out.getvalue())
        self.assertNotIn('2026-', out.getvalue())
        run.assert_called_once()
        self.assertEqual(run.call_args.args[0][:5], ['kubectl', 'get', 'pods', '-n', 'shiba-browser'])
        self.assertEqual(run.call_args.kwargs['stderr'], subprocess.DEVNULL)
        self.assertNotRegex(timing.PROJECTION, r'\.spec|\.uid|\.message|\.image|\.env|\.metadata\.name')
        run.side_effect = subprocess.CalledProcessError(1, [private], stderr=private)
        with self.assertRaises(SystemExit) as error:
            timing.main()
        self.assertNotIn(private, str(error.exception))
