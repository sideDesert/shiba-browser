package livekit

import (
	"strings"
	"testing"

	"github.com/livekit/protocol/auth"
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

	// Test with canPublishData = true (master user)
	token, err := client.GenerateParticipantToken("test-room", "user-123", "Test User", true)
	if err != nil {
		t.Fatalf("failed to generate token: %v", err)
	}

	if token == "" {
		t.Error("expected non-empty token")
	}

	// Verify the token is a valid JWT (has 3 parts)
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		t.Errorf("expected JWT with 3 parts, got %d", len(parts))
	}

	// Verify the token can be parsed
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

	// Test with canPublishData = false (non-master user)
	token, err := client.GenerateParticipantToken("test-room", "user-456", "Regular User", false)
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

	// Verify the token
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

	// Browser can publish video/audio
	if grants.Video.CanPublish == nil || !*grants.Video.CanPublish {
		t.Error("expected CanPublish to be true for browser")
	}

	// Browser can subscribe to receive data channel messages
	if grants.Video.CanSubscribe == nil || !*grants.Video.CanSubscribe {
		t.Error("expected CanSubscribe to be true for browser (to receive input data)")
	}

	// Browser cannot publish data back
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
	if !video.RoomJoin || video.Room != "test-room" || !video.Hidden {
		t.Error("input receiver should join only the requested room as a hidden participant")
	}
	if video.CanPublish == nil || *video.CanPublish || video.CanPublishData == nil || *video.CanPublishData {
		t.Error("input receiver should be unable to publish tracks or data")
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

	token, err := client.GenerateParticipantToken("test-room", "user-123", "Test User", false)
	if err != nil {
		t.Fatalf("failed to generate token: %v", err)
	}

	// Verify token can be parsed and verified successfully
	verifier, err := auth.ParseAPIToken(token)
	if err != nil {
		t.Fatalf("failed to parse token: %v", err)
	}

	grants, err := verifier.Verify("api-secret-with-at-least-32-chars")
	if err != nil {
		t.Fatalf("failed to verify token: %v", err)
	}

	// Verify basic grant properties
	if grants.Identity != "user-123" {
		t.Errorf("expected identity 'user-123', got %s", grants.Identity)
	}
}

func TestClient_DifferentRooms(t *testing.T) {
	client := NewClient("wss://livekit.example.com", "api-key", "api-secret-with-at-least-32-chars")

	rooms := []string{"room-a", "room-b", "room-c"}

	for _, roomName := range rooms {
		t.Run(roomName, func(t *testing.T) {
			token, err := client.GenerateParticipantToken(roomName, "user-1", "User", false)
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
			token, err := client.GenerateParticipantToken("test-room", user.id, user.name, false)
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
