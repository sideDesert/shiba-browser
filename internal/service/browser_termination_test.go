package service

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/google/uuid"
	v1 "k8s.io/api/core/v1"
)

func TestBrowserProfileFailureSignal(t *testing.T) {
	const marker = "shiba:profile_unavailable"
	for _, tc := range []struct {
		name, container, message string
		phase                    v1.PodPhase
		code                     int32
		want                     bool
	}{
		{"worker", "shiba-browser", marker, v1.PodFailed, 1, true},
		{"other container", "sidecar", marker, v1.PodFailed, 1, false},
		{"other status", "shiba-browser", marker, v1.PodRunning, 1, false},
		{"other exit", "shiba-browser", marker, v1.PodFailed, 137, false},
		{"newline", "shiba-browser", marker + "\n", v1.PodFailed, 1, false},
		{"suffix", "shiba-browser", marker + " private", v1.PodFailed, 1, false},
		{"other message", "shiba-browser", "private", v1.PodFailed, 1, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			end := &v1.ContainerStateTerminated{ExitCode: tc.code, Message: tc.message}
			p := &v1.Pod{Status: v1.PodStatus{Phase: tc.phase, ContainerStatuses: []v1.ContainerStatus{
				{Name: tc.container, State: v1.ContainerState{Terminated: end}},
			}}}
			out := browserStatus(browserFromPod(uuid.New(), p))
			data, err := json.Marshal(out)
			if err != nil || strings.Contains(string(data), "private") || strings.Contains(string(data), "shiba:") {
				t.Fatal("unexpected termination data in browser status")
			}
			if out.Container.ProfileUnavailable != tc.want || strings.Contains(string(data), `"profile_unavailable"`) != tc.want {
				t.Fatalf("profile failure signal should be %v", tc.want)
			}
		})
	}
}
