"""Opt-in one-shot startup snapshot. Only bounded states and elapsed seconds leave the tool."""

import datetime as dt
import json
import subprocess
import sys


SCHEDULE = '.status.conditions[?(@.type=="PodScheduled")]'
SANDBOX = '.status.conditions[?(@.type=="PodReadyToStartContainers")]'
WORKER = '.status.containerStatuses[?(@.name=="shiba-browser")]'
FIELDS = (
    '.metadata.creationTimestamp', '.status.phase',
    SCHEDULE + '.status', SCHEDULE + '.lastTransitionTime', SCHEDULE + '.reason',
    SANDBOX + '.status', SANDBOX + '.lastTransitionTime',
    WORKER + '.state.running.startedAt', WORKER + '.state.terminated.startedAt',
    WORKER + '.state.waiting.reason',
)
# Do not pipe the pod spec, conditions' messages or raw status into the script.
PROJECTION = '{range .items[*]}' + r'{"\t"}'.join('{' + key + '}' for key in FIELDS) + r'{"\n"}{end}'


def timestamp(raw):
    if raw and raw != 'null':
        value = dt.datetime.fromisoformat(raw.replace('Z', '+00:00'))
        if value.tzinfo:
            return value


def seconds(a, b):
    if a and b and b >= a:
        return int((b - a).total_seconds())


def summarize(line, now):
    created, phase, assigned, assigned_at, reason, ready, ready_at, running, ended, wait = line.split('\t')
    start = timestamp(created)
    if not start:
        raise ValueError
    node = timestamp(assigned_at) if assigned == 'True' else None
    sandbox = timestamp(ready_at) if ready == 'True' else None
    worker = timestamp(running or ended)
    # Recreated sandboxes can carry a later transition than the original start.
    if worker and sandbox and sandbox > worker:
        sandbox = None
    state = phase if phase in ('Pending', 'Running', 'Failed', 'Succeeded') else 'Unknown'
    if state == 'Pending':
        if assigned == 'False' and reason == 'Unschedulable':
            state = 'Unschedulable'
        elif wait in ('ContainerCreating', 'ErrImagePull', 'ImagePullBackOff', 'InvalidImageName',
                      'CreateContainerConfigError', 'CreateContainerError'):
            state = wait
    return start, {
        'state': state,
        'scheduling_s': seconds(start, node),
        'scheduled_to_sandbox_s': seconds(node, sandbox),
        'sandbox_to_worker_s': seconds(sandbox, worker),
        'scheduled_to_worker_s': seconds(node, worker),
        'created_to_worker_s': seconds(start, worker),
        'pending_s': seconds(start, now) if phase == 'Pending' and not worker else None,
    }


def main():
    try:
        result = subprocess.run([
            'kubectl', 'get', 'pods', '-n', 'shiba-browser', '--request-timeout=8s',
            '-l', 'shibabrowser.xyz/user-id,shibabrowser.xyz/call-id', '-o', 'jsonpath=' + PROJECTION,
        ], stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdout=subprocess.PIPE,
            text=True, check=True, timeout=12)
        now = dt.datetime.now(dt.timezone.utc)
        rows = [summarize(line, now) for line in result.stdout.splitlines()]
    except (OSError, subprocess.SubprocessError, ValueError, OverflowError):
        sys.exit('Startup timing unavailable. Check the current context and existing pod list access.')
    print(json.dumps([row for _, row in sorted(rows, key=lambda item: item[0], reverse=True)]))


if __name__ == '__main__':
    if sys.argv[1:] != ['--current-context']:
        sys.exit('Usage: python3 etc/scripts/browser_pod_timing.py --current-context')
    main()
