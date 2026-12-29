package livekit

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/google/uuid"
	"github.com/livekit/protocol/auth"
	lk "github.com/livekit/protocol/livekit"
	"github.com/twitchtv/twirp"
	"google.golang.org/protobuf/proto"
)

func TestNewClient(t *testing.T) {
	client := NewClient("wss://livekit.example.com", "api-key", "api-secret")

	if client == nil {
		t.Fatal("expected non-nil client")
	}

	if client.url != "wss://livekit.example.com" {
		t.Errorf("expected url 'wss://livekit.example.com', got %s", client.url)
	}

	if client.apiKey != "api-key" {
		t.Errorf("expected apiKey 'api-key', got %s", client.apiKey)
	}

	if client.apiSecret != "api-secret" {
		t.Errorf("expected apiSecret 'api-secret', got %s", client.apiSecret)
	}

	if client.roomSvc == nil {
		t.Error("expected non-nil roomSvc")
	}
}

func TestClient_GetURL(t *testing.T) {
	client := NewClient("wss://livekit.example.com", "key", "secret")

	got := client.GetURL()
	if got != "wss://livekit.example.com" {
		t.Errorf("expected 'wss://livekit.example.com', got %s", got)
	}
}

func TestClient_GenerateParticipantToken(t *testing.T) {
	client := NewClient("wss://livekit.example.com", "api-key", "api-secret-with-at-least-32-chars")

	token, err := client.GenerateParticipantToken("test-room", "user-123", "Test User", true, false)
	if err != nil {
		t.Fatalf("failed to generate token: %v", err)
	}

	if token == "" {
		t.Error("expected non-empty token")
	}

	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		t.Errorf("expected JWT with 3 parts, got %d", len(parts))
	}

	verifier, err := auth.ParseAPIToken(token)
	if err != nil {
		t.Fatalf("failed to parse token: %v", err)
	}

	grants, err := verifier.Verify("api-secret-with-at-least-32-chars")
	if err != nil {
		t.Fatalf("failed to verify token: %v", err)
	}

	if grants.Identity != "user-123" {
		t.Errorf("expected identity 'user-123', got %s", grants.Identity)
	}

	if grants.Name != "Test User" {
		t.Errorf("expected name 'Test User', got %s", grants.Name)
	}

	if grants.Video == nil {
		t.Fatal("expected non-nil video grant")
	}

	if !grants.Video.RoomJoin {
		t.Error("expected RoomJoin to be true")
	}

	if grants.Video.Room != "test-room" {
		t.Errorf("expected room 'test-room', got %s", grants.Video.Room)
	}

	if grants.Video.CanPublish == nil || !*grants.Video.CanPublish {
		t.Error("expected CanPublish to be true")
	}

	if grants.Video.CanSubscribe == nil || !*grants.Video.CanSubscribe {
		t.Error("expected CanSubscribe to be true")
	}

	if grants.Video.CanPublishData == nil || !*grants.Video.CanPublishData {
		t.Error("expected CanPublishData to be true for master")
	}
}

func TestClient_GenerateParticipantToken_NonMaster(t *testing.T) {
	client := NewClient("wss://livekit.example.com", "api-key", "api-secret-with-at-least-32-chars")

	token, err := client.GenerateParticipantToken("test-room", "user-456", "Regular User", false, false)
	if err != nil {
		t.Fatalf("failed to generate token: %v", err)
	}

	verifier, err := auth.ParseAPIToken(token)
	if err != nil {
		t.Fatalf("failed to parse token: %v", err)
	}

	grants, err := verifier.Verify("api-secret-with-at-least-32-chars")
	if err != nil {
		t.Fatalf("failed to verify token: %v", err)
	}

	if grants.Video.CanPublishData == nil || *grants.Video.CanPublishData {
		t.Error("expected CanPublishData to be false for non-master")
	}
}

func TestClient_GenerateBrowserPublishToken(t *testing.T) {
	client := NewClient("wss://livekit.example.com", "api-key", "api-secret-with-at-least-32-chars")

	token, err := client.GenerateBrowserPublishToken("test-room", "browser-123")
	if err != nil {
		t.Fatalf("failed to generate token: %v", err)
	}

	if token == "" {
		t.Error("expected non-empty token")
	}

	verifier, err := auth.ParseAPIToken(token)
	if err != nil {
		t.Fatalf("failed to parse token: %v", err)
	}

	grants, err := verifier.Verify("api-secret-with-at-least-32-chars")
	if err != nil {
		t.Fatalf("failed to verify token: %v", err)
	}

	if grants.Identity != "browser-123" {
		t.Errorf("expected identity 'browser-123', got %s", grants.Identity)
	}

	if grants.Name != "Browser" {
		t.Errorf("expected name 'Browser', got %s", grants.Name)
	}

	if grants.Video == nil {
		t.Fatal("expected non-nil video grant")
	}

	if !grants.Video.RoomJoin {
		t.Error("expected RoomJoin to be true")
	}

	if grants.Video.Room != "test-room" {
		t.Errorf("expected room 'test-room', got %s", grants.Video.Room)
	}

	if grants.Video.CanPublish == nil || !*grants.Video.CanPublish {
		t.Error("expected CanPublish to be true for browser")
	}

	if grants.Video.CanSubscribe == nil || !*grants.Video.CanSubscribe {
		t.Error("expected CanSubscribe to be true for browser (to receive input data)")
	}

	if grants.Video.CanPublishData == nil || *grants.Video.CanPublishData {
		t.Error("expected CanPublishData to be false for browser")
	}
}

func TestClient_GenerateBrowserInputToken(t *testing.T) {
	const secret = "api-secret-with-at-least-32-chars"
	client := NewClient("wss://livekit.example.com", "api-key", secret)
	token, err := client.GenerateBrowserInputToken("test-room", "input-browser-123")
	if err != nil {
		t.Fatal(err)
	}
	verifier, err := auth.ParseAPIToken(token)
	if err != nil {
		t.Fatal(err)
	}
	grants, err := verifier.Verify(secret)
	if err != nil {
		t.Fatal(err)
	}
	if grants.Identity != "input-browser-123" || grants.Video == nil {
		t.Fatalf("unexpected input token identity or missing video grant: %s", grants.Identity)
	}
	video := grants.Video
	if !video.RoomJoin || video.Room != "test-room" || video.Hidden {
		t.Error("input receiver should be identifiable by clients in the requested room")
	}
	if video.CanPublish == nil || *video.CanPublish || video.CanPublishData == nil || !*video.CanPublishData {
		t.Error("input receiver should be able to send clipboard replies, with track publishing disabled")
	}
}

func TestClient_boolPtr(t *testing.T) {
	client := NewClient("url", "key", "secret")

	truePtr := client.boolPtr(true)
	if truePtr == nil || !*truePtr {
		t.Error("expected true pointer")
	}

	falsePtr := client.boolPtr(false)
	if falsePtr == nil || *falsePtr {
		t.Error("expected false pointer")
	}
}

func TestClient_TokenGeneration(t *testing.T) {
	client := NewClient("wss://livekit.example.com", "api-key", "api-secret-with-at-least-32-chars")

	token, err := client.GenerateParticipantToken("test-room", "user-123", "Test User", false, false)
	if err != nil {
		t.Fatalf("failed to generate token: %v", err)
	}

	verifier, err := auth.ParseAPIToken(token)
	if err != nil {
		t.Fatalf("failed to parse token: %v", err)
	}

	grants, err := verifier.Verify("api-secret-with-at-least-32-chars")
	if err != nil {
		t.Fatalf("failed to verify token: %v", err)
	}

	if grants.Identity != "user-123" {
		t.Errorf("expected identity 'user-123', got %s", grants.Identity)
	}
}

func TestClient_DifferentRooms(t *testing.T) {
	client := NewClient("wss://livekit.example.com", "api-key", "api-secret-with-at-least-32-chars")

	rooms := []string{"room-a", "room-b", "room-c"}

	for _, roomName := range rooms {
		t.Run(roomName, func(t *testing.T) {
			token, err := client.GenerateParticipantToken(roomName, "user-1", "User", false, false)
			if err != nil {
				t.Fatalf("failed to generate token: %v", err)
			}

			verifier, err := auth.ParseAPIToken(token)
			if err != nil {
				t.Fatalf("failed to parse token: %v", err)
			}

			grants, err := verifier.Verify("api-secret-with-at-least-32-chars")
			if err != nil {
				t.Fatalf("failed to verify token: %v", err)
			}

			if grants.Video.Room != roomName {
				t.Errorf("expected room %s, got %s", roomName, grants.Video.Room)
			}
		})
	}
}

func TestClient_DifferentUsers(t *testing.T) {
	client := NewClient("wss://livekit.example.com", "api-key", "api-secret-with-at-least-32-chars")

	users := []struct {
		id   string
		name string
	}{
		{"user-1", "Alice"},
		{"user-2", "Bob"},
		{"user-3", "Charlie"},
	}

	for _, user := range users {
		t.Run(user.id, func(t *testing.T) {
			token, err := client.GenerateParticipantToken("test-room", user.id, user.name, false, false)
			if err != nil {
				t.Fatalf("failed to generate token: %v", err)
			}

			verifier, err := auth.ParseAPIToken(token)
			if err != nil {
				t.Fatalf("failed to parse token: %v", err)
			}

			grants, err := verifier.Verify("api-secret-with-at-least-32-chars")
			if err != nil {
				t.Fatalf("failed to verify token: %v", err)
			}

			if grants.Identity != user.id {
				t.Errorf("expected identity %s, got %s", user.id, grants.Identity)
			}

			if grants.Name != user.name {
				t.Errorf("expected name %s, got %s", user.name, grants.Name)
			}
		})
	}
}

func TestHumanViewers(t *testing.T) {
	viewer := uuid.New()
	participants := []*lk.ParticipantInfo{
		{Identity: viewer.String(), State: lk.ParticipantInfo_ACTIVE},
		{Identity: viewer.String(), State: lk.ParticipantInfo_ACTIVE},
		{Identity: uuid.NewString(), State: lk.ParticipantInfo_DISCONNECTED},
		{Identity: uuid.NewString(), State: lk.ParticipantInfo_JOINING},
		{Identity: "browser-room", State: lk.ParticipantInfo_ACTIVE},
		{Identity: "input-browser-room", State: lk.ParticipantInfo_ACTIVE},
	}
	if viewers := humanViewers(participants); len(viewers) != 1 || !viewers[viewer] {
		t.Fatalf("wanted the single connected human, got %v", viewers)
	}
}

func TestConnectedViewersExpiredRoom(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		twirp.WriteError(w, twirp.NotFoundError("room does not exist"))
	}))
	defer server.Close()
	client := NewClient(server.URL, "key", "secret")
	viewers, err := client.ConnectedViewers(context.Background(), "expired")
	if err != nil || len(viewers) != 0 {
		t.Fatalf("expired room should be empty, got %v, %v", viewers, err)
	}
}

func TestRemoveParticipantAlreadyGone(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		twirp.WriteError(w, twirp.NotFoundError("participant does not exist"))
	}))
	defer server.Close()
	client := NewClient(server.URL, "key", "secret")
	if err := client.RemoveParticipant(context.Background(), "club", "guest"); err != nil {
		t.Fatal(err)
	}
}

func TestScreenTracks(t *testing.T) {
	for _, tc := range []struct {
		identity    string
		source      lk.TrackSource
		kind        lk.TrackType
		muted, want bool
	}{
		{uuid.NewString(), lk.TrackSource_CAMERA, lk.TrackType_VIDEO, false, false},
		{uuid.NewString(), lk.TrackSource_SCREEN_SHARE, lk.TrackType_VIDEO, false, true},
		{"browser-worker", lk.TrackSource_CAMERA, lk.TrackType_VIDEO, false, true},
		{"browser-worker", lk.TrackSource_CAMERA, lk.TrackType_VIDEO, true, false},
		{"browser-worker", lk.TrackSource_MICROPHONE, lk.TrackType_AUDIO, false, false},
		{"recorder", lk.TrackSource_SCREEN_SHARE, lk.TrackType_VIDEO, false, false},
	} {
		p := &lk.ParticipantInfo{Identity: tc.identity, State: lk.ParticipantInfo_ACTIVE, Tracks: []*lk.TrackInfo{{Source: tc.source, Type: tc.kind, Muted: tc.muted}}}
		if (activeScreen([]*lk.ParticipantInfo{p}) != nil) != tc.want {
			t.Errorf("wrong screening status for %+v", tc)
		}
		p.State = lk.ParticipantInfo_DISCONNECTED
		if activeScreen([]*lk.ParticipantInfo{p}) != nil {
			t.Error("disconnected track counted")
		}
	}
}

func TestScreenHostIsPublisher(t *testing.T) {
	host := uuid.New()
	for _, identity := range []string{host.String(), "browser-" + host.String(), "browser-" + host.String() + "-" + uuid.NewString()} {
		screen := activeScreen([]*lk.ParticipantInfo{
			{Identity: uuid.NewString(), State: lk.ParticipantInfo_ACTIVE, Tracks: []*lk.TrackInfo{{Type: lk.TrackType_VIDEO, Source: lk.TrackSource_CAMERA}}},
			{Identity: identity, State: lk.ParticipantInfo_ACTIVE, Tracks: []*lk.TrackInfo{{Type: lk.TrackType_VIDEO, Source: lk.TrackSource_SCREEN_SHARE}}},
		})
		if screen == nil || screen.HostID != host {
			t.Errorf("publisher %s: %+v", identity, screen)
		}
	}
}

func TestOwnerJoinMarker(t *testing.T) {
	const secret = "synthetic-secret-for-local-token-tests"
	c := NewClient("http://localhost", "key", secret)
	for _, tc := range []struct{ publish, rejoin bool }{{true, false}, {false, true}, {true, true}} {
		token, err := c.GenerateParticipantToken("room", uuid.NewString(), "owner", tc.publish, tc.rejoin)
		if err != nil {
			t.Fatal(err)
		}
		v, err := auth.ParseAPIToken(token)
		if err != nil {
			t.Fatal(err)
		}
		g, err := v.Verify(secret)
		if err != nil {
			t.Fatal(err)
		}
		if (g.Attributes[rosterSync] == "pending") != (tc.publish && tc.rejoin) || g.Video.GetCanPublishData() != tc.publish || g.Video.GetCanUpdateOwnMetadata() {
			t.Fatal("unexpected marker or permissions")
		}
	}
}

func TestSyncBrowserOwner(t *testing.T) {
	id := uuid.NewString()
	browser := "browser-" + id + "-" + uuid.NewString()
	active := func(name string) *lk.ParticipantInfo {
		return &lk.ParticipantInfo{Identity: name, State: lk.ParticipantInfo_ACTIVE}
	}
	event := active(id)
	event.Sid = "current"
	event.Attributes = map[string]string{rosterSync: "pending"}
	event.Permission = &lk.ParticipantPermission{CanPublishData: true}
	for _, name := range []string{"current", "old session", "revoked", "left", "published", "duplicate", "stopped", "replaced", "helper gone", "other owner", "unavailable", "old grant"} {
		t.Run(name, func(t *testing.T) {
			join := proto.Clone(event).(*lk.ParticipantInfo)
			owner := proto.Clone(event).(*lk.ParticipantInfo)
			pub, helper := active(browser), active("input-"+browser)
			switch name {
			case "old session":
				owner.Sid = "replacement"
			case "revoked":
				owner.Permission.CanPublishData = false
			case "left":
				owner.State = lk.ParticipantInfo_DISCONNECTED
			case "published":
				owner.IsPublisher = true
			case "duplicate":
				owner.Attributes = nil
			case "stopped":
				pub.State = lk.ParticipantInfo_DISCONNECTED
			case "replaced":
				helper.Identity = "input-" + browser + "-other"
			case "helper gone":
				helper.State = lk.ParticipantInfo_DISCONNECTED
			case "other owner":
				pub.Identity = "browser-" + uuid.NewString() + "-" + uuid.NewString()
				helper.Identity = "input-" + pub.Identity
			case "old grant":
				join.Attributes = nil
			}
			var writes atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if name == "old grant" {
					t.Error("unexpected RPC")
				}
				if name == "unavailable" {
					twirp.WriteError(w, twirp.NotFoundError("gone"))
					return
				}
				var reply proto.Message
				switch r.URL.Path {
				case "/twirp/livekit.RoomService/ListParticipants":
					reply = &lk.ListParticipantsResponse{Participants: []*lk.ParticipantInfo{helper, owner, pub}}
				case "/twirp/livekit.RoomService/UpdateParticipant":
					writes.Add(1)
					body, _ := io.ReadAll(r.Body)
					var req lk.UpdateParticipantRequest
					want := &lk.UpdateParticipantRequest{Room: "room", Identity: id, Attributes: map[string]string{rosterSync: ""}}
					if proto.Unmarshal(body, &req) != nil || !proto.Equal(&req, want) {
						t.Error("must clear only the marker")
					}
					reply = owner
				default:
					t.Error("unexpected RPC")
					return
				}
				payload, _ := proto.Marshal(reply)
				w.Header().Set("Content-Type", "application/protobuf")
				w.Write(payload)
			}))
			defer server.Close()
			NewClient(server.URL, "key", "secret").SyncBrowserOwner(t.Context(), "room", join)
			var want int32
			if name == "current" {
				want = 1
			}
			if writes.Load() != want {
				t.Fatalf("updates %d want %d", writes.Load(), want)
			}
		})
	}
}
