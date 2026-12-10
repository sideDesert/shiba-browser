package livekit

import (
	"context"
	"fmt"
	"time"

	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	lksdk "github.com/livekit/server-sdk-go/v2"
)

type Client struct {
	url       string
	apiKey    string
	apiSecret string
	roomSvc   *lksdk.RoomServiceClient
}

func NewClient(url, apiKey, apiSecret string) *Client {
	roomSvc := lksdk.NewRoomServiceClient(url, apiKey, apiSecret)
	return &Client{
		url:       url,
		apiKey:    apiKey,
		apiSecret: apiSecret,
		roomSvc:   roomSvc,
	}
}

func (c *Client) boolPtr(b bool) *bool {
	return &b
}

// CreateRoom creates a new LiveKit room
func (c *Client) CreateRoom(ctx context.Context, roomName string) (*livekit.Room, error) {
	return c.roomSvc.CreateRoom(ctx, &livekit.CreateRoomRequest{
		Name:            roomName,
		EmptyTimeout:    60 * 5, // 5 minutes
		MaxParticipants: 100,
	})
}

// DeleteRoom deletes a LiveKit room
func (c *Client) DeleteRoom(ctx context.Context, roomName string) error {
	_, err := c.roomSvc.DeleteRoom(ctx, &livekit.DeleteRoomRequest{
		Room: roomName,
	})
	return err
}

// GetRoom gets info about a room
func (c *Client) GetRoom(ctx context.Context, roomName string) (*livekit.Room, error) {
	rooms, err := c.roomSvc.ListRooms(ctx, &livekit.ListRoomsRequest{
		Names: []string{roomName},
	})
	if err != nil {
		return nil, err
	}
	if len(rooms.Rooms) == 0 {
		return nil, fmt.Errorf("room not found: %s", roomName)
	}
	return rooms.Rooms[0], nil
}

// RemoveParticipant removes a participant from a room
func (c *Client) RemoveParticipant(ctx context.Context, roomName, identity string) error {
	_, err := c.roomSvc.RemoveParticipant(ctx, &livekit.RoomParticipantIdentity{
		Room:     roomName,
		Identity: identity,
	})
	return err
}

// MuteParticipant mutes/unmutes a participant's track
func (c *Client) MuteParticipant(ctx context.Context, roomName, identity string, muted bool) error {
	// Get participant info first
	participant, err := c.roomSvc.GetParticipant(ctx, &livekit.RoomParticipantIdentity{
		Room:     roomName,
		Identity: identity,
	})
	if err != nil {
		return err
	}

	// Mute all audio tracks
	for _, track := range participant.Tracks {
		if track.Type == livekit.TrackType_AUDIO {
			_, err = c.roomSvc.MutePublishedTrack(ctx, &livekit.MuteRoomTrackRequest{
				Room:     roomName,
				Identity: identity,
				TrackSid: track.Sid,
				Muted:    muted,
			})
			if err != nil {
				return err
			}
		}
	}
	return nil
}

// GenerateParticipantToken creates a token for a user to join a room
// If canPublishData is true, the user can send data channel messages (for browser control)
func (c *Client) GenerateParticipantToken(roomName, userID, displayName string, canPublishData bool) (string, error) {
	at := auth.NewAccessToken(c.apiKey, c.apiSecret)
	grant := &auth.VideoGrant{
		RoomJoin:       true,
		Room:           roomName,
		CanPublish:     c.boolPtr(true),
		CanSubscribe:   c.boolPtr(true),
		CanPublishData: c.boolPtr(canPublishData),
	}
	at.SetVideoGrant(grant).
		SetIdentity(userID).
		SetName(displayName).
		SetValidFor(24 * time.Hour)
	return at.ToJWT()
}

// GenerateBrowserPublishToken creates a token for the browser container
// The browser can publish video/audio.
func (c *Client) GenerateBrowserPublishToken(roomName, identity string) (string, error) {
	at := auth.NewAccessToken(c.apiKey, c.apiSecret)
	grant := &auth.VideoGrant{
		RoomJoin:       true,
		Room:           roomName,
		CanPublish:     c.boolPtr(true), // Publish video/audio stream
		CanSubscribe:   c.boolPtr(true),
		CanPublishData: c.boolPtr(false), // Cannot send data back
	}
	at.SetVideoGrant(grant).
		SetIdentity(identity).
		SetName("Browser").
		SetValidFor(24 * time.Hour)
	return at.ToJWT()
}

// GenerateBrowserInputToken gives the input receiver its own LiveKit participant.
func (c *Client) GenerateBrowserInputToken(roomName, identity string) (string, error) {
	return auth.NewAccessToken(c.apiKey, c.apiSecret).
		SetVideoGrant(&auth.VideoGrant{
			RoomJoin:       true,
			Room:           roomName,
			Hidden:         true,
			CanPublish:     c.boolPtr(false),
			CanSubscribe:   c.boolPtr(true),
			CanPublishData: c.boolPtr(false),
		}).
		SetIdentity(identity).
		SetValidFor(24 * time.Hour).
		ToJWT()
}

// GetURL returns the LiveKit server URL
func (c *Client) GetURL() string {
	return c.url
}
