package livekit

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	lksdk "github.com/livekit/server-sdk-go/v2"
	"github.com/twitchtv/twirp"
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

func (c *Client) CreateRoom(ctx context.Context, roomName string) (*livekit.Room, error) {
	return c.roomSvc.CreateRoom(ctx, &livekit.CreateRoomRequest{
		Name:            roomName,
		EmptyTimeout:    60 * 5,
		MaxParticipants: 100,
	})
}

func (c *Client) DeleteRoom(ctx context.Context, roomName string) error {
	_, err := c.roomSvc.DeleteRoom(ctx, &livekit.DeleteRoomRequest{
		Room: roomName,
	})
	return err
}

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

// ConnectedViewers excludes recorder and browser workers, which use non-user identities.
func (c *Client) ConnectedViewers(ctx context.Context, roomName string) (map[uuid.UUID]bool, error) {
	result, err := c.roomSvc.ListParticipants(ctx, &livekit.ListParticipantsRequest{Room: roomName})
	if err != nil {
		var rpcErr twirp.Error
		if errors.As(err, &rpcErr) && rpcErr.Code() == twirp.NotFound {
			return nil, nil
		}
		return nil, err
	}
	return humanViewers(result.Participants), nil
}

func humanViewers(participants []*livekit.ParticipantInfo) map[uuid.UUID]bool {
	viewers := make(map[uuid.UUID]bool)
	for _, participant := range participants {
		if participant.GetState() == livekit.ParticipantInfo_ACTIVE {
			if id, err := uuid.Parse(participant.GetIdentity()); err == nil {
				viewers[id] = true
			}
		}
	}
	return viewers
}

func (c *Client) RemoveParticipant(ctx context.Context, roomName, identity string) error {
	_, err := c.roomSvc.RemoveParticipant(ctx, &livekit.RoomParticipantIdentity{
		Room:     roomName,
		Identity: identity,
	})
	return err
}

func (c *Client) MuteParticipant(ctx context.Context, roomName, identity string, muted bool) error {
	participant, err := c.roomSvc.GetParticipant(ctx, &livekit.RoomParticipantIdentity{
		Room:     roomName,
		Identity: identity,
	})
	if err != nil {
		return err
	}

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

func (c *Client) GenerateBrowserPublishToken(roomName, identity string) (string, error) {
	at := auth.NewAccessToken(c.apiKey, c.apiSecret)
	grant := &auth.VideoGrant{
		RoomJoin:       true,
		Room:           roomName,
		CanPublish:     c.boolPtr(true),
		CanSubscribe:   c.boolPtr(true),
		CanPublishData: c.boolPtr(false),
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
			CanPublish:     c.boolPtr(false),
			CanSubscribe:   c.boolPtr(true),
			CanPublishData: c.boolPtr(true),
		}).
		SetIdentity(identity).
		SetValidFor(24 * time.Hour).
		ToJWT()
}

func (c *Client) GetURL() string {
	return c.url
}
