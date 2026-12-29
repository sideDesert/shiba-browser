package livekit

import (
	"context"
	"errors"
	"strings"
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
	var rpcErr twirp.Error
	if errors.As(err, &rpcErr) && rpcErr.Code() == twirp.NotFound {
		return nil
	}
	return err
}

// ConnectedViewers excludes recorder and browser workers, which use non-user identities.
func (c *Client) ConnectedViewers(ctx context.Context, roomName string) (map[uuid.UUID]bool, error) {
	viewers, _, err := c.RoomPresence(ctx, roomName)
	return viewers, err
}

// A nil screen means no video. Older browser identities can stream without an identifiable host.
type Screen struct {
	HostID uuid.UUID
}

func (c *Client) RoomPresence(ctx context.Context, roomName string) (map[uuid.UUID]bool, *Screen, error) {
	result, err := c.roomSvc.ListParticipants(ctx, &livekit.ListParticipantsRequest{Room: roomName})
	if err != nil {
		var rpcErr twirp.Error
		if errors.As(err, &rpcErr) && rpcErr.Code() == twirp.NotFound {
			return nil, nil, nil
		}
		return nil, nil, err
	}
	viewers := humanViewers(result.Participants)
	return viewers, activeScreen(result.Participants), nil
}

func activeScreen(participants []*livekit.ParticipantInfo) *Screen {
	for _, p := range participants {
		if p.GetState() != livekit.ParticipantInfo_ACTIVE {
			continue
		}
		identity, browser := strings.CutPrefix(p.GetIdentity(), "browser-")
		// Browser publishers append a per-launch UUID to the owner's UUID.
		if browser && len(identity) > 36 && identity[36] == '-' {
			identity = identity[:36]
		}
		host, err := uuid.Parse(identity)
		for _, track := range p.GetTracks() {
			if track.GetType() != livekit.TrackType_VIDEO || track.GetMuted() {
				continue
			}
			if browser || (err == nil && track.GetSource() == livekit.TrackSource_SCREEN_SHARE) {
				return &Screen{HostID: host}
			}
		}
	}
	return nil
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
	var rpcErr twirp.Error
	if errors.As(err, &rpcErr) && rpcErr.Code() == twirp.NotFound {
		return nil
	}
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

const rosterSync = "shiba.rosterSync"

// LiveKit batches subscriber-only joins. Clearing this per-join marker triggers
// an immediate roster broadcast, even when the owner publishes no media.
// This is best effort. Only the helper decides whether an input is authorized.
func (c *Client) SyncBrowserOwner(ctx context.Context, room string, joined *livekit.ParticipantInfo) {
	if joined.GetAttributes()[rosterSync] != "pending" || joined.GetSid() == "" ||
		joined.GetState() != livekit.ParticipantInfo_ACTIVE || joined.IsPublisher ||
		!joined.GetPermission().GetCanPublishData() || uuid.Validate(joined.Identity) != nil {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
	defer cancel()
	list, err := c.roomSvc.ListParticipants(ctx, &livekit.ListParticipantsRequest{Room: room})
	if err != nil {
		return
	}
	prefix := "browser-" + joined.Identity + "-"
	var current bool
	active := make(map[string]bool)
	for _, p := range list.Participants {
		if p.State != livekit.ParticipantInfo_ACTIVE {
			continue
		}
		active[p.Identity] = true
		if p.Identity == joined.Identity && p.Sid == joined.Sid {
			current = p.Attributes[rosterSync] == "pending" && p.GetPermission().GetCanPublishData() && !p.IsPublisher
		}
	}
	if !current {
		return
	}
	for id := range active {
		if strings.HasPrefix(id, prefix) && active["input-"+id] {
			_, _ = c.roomSvc.UpdateParticipant(ctx, &livekit.UpdateParticipantRequest{
				Room: room, Identity: joined.Identity, Attributes: map[string]string{rosterSync: ""},
			})
			return
		}
	}
}

// If canPublishData is true, the user can send data channel messages (for browser control)
func (c *Client) GenerateParticipantToken(roomName, userID, displayName string, canPublishData, rejoining bool) (string, error) {
	at := auth.NewAccessToken(c.apiKey, c.apiSecret)
	grant := &auth.VideoGrant{
		RoomJoin:       true,
		Room:           roomName,
		CanPublish:     c.boolPtr(true),
		CanSubscribe:   c.boolPtr(true),
		CanPublishData: c.boolPtr(canPublishData),
	}
	if rejoining && canPublishData {
		at.SetAttributes(map[string]string{rosterSync: "pending"})
	}
	at.SetVideoGrant(grant).
		SetIdentity(userID).
		SetName(displayName).
		SetValidFor(2 * time.Minute)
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
		SetValidFor(2 * time.Minute)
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
		SetValidFor(2 * time.Minute).
		ToJWT()
}

func (c *Client) GetURL() string {
	return c.url
}

// A viewer promoted during a screening still has the grants from their original join.
func (c *Client) SetBrowserInput(ctx context.Context, room, identity string, allowed bool) error {
	p, err := c.roomSvc.GetParticipant(ctx, &livekit.RoomParticipantIdentity{Room: room, Identity: identity})
	if err == nil {
		if p.Permission == nil {
			return errors.New("missing LiveKit participant permissions")
		}
		if p.Permission.CanPublishData == allowed {
			return nil
		}
		p.Permission.CanPublishData = allowed
		_, err = c.roomSvc.UpdateParticipant(ctx, &livekit.UpdateParticipantRequest{Room: room, Identity: identity, Permission: p.Permission})
	}
	var rpcErr twirp.Error
	if !allowed && errors.As(err, &rpcErr) && rpcErr.Code() == twirp.NotFound {
		return nil
	}
	return err
}
