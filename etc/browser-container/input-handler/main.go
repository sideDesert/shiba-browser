package main

import (
	"context"
	"encoding/json"
	"log"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	lksdk "github.com/livekit/server-sdk-go/v2"
)

// Both the challenge reply and input deadlines use this process's monotonic
// clock. Neither end has to trust or synchronize the other device's wall time.
var inputEpoch = time.Now()

func helperMillis() int64 { return time.Since(inputEpoch).Milliseconds() }

func healthReply(nonce [16]byte) []byte {
	return strconv.AppendInt(append(nonce[:], ':'), helperMillis(), 10)
}

func main() {
	os.Exit(run())
}

func run() int {
	livekitURL := os.Getenv("LIVEKIT_URL")
	livekitToken := os.Getenv("LIVEKIT_TOKEN")
	os.Unsetenv("LIVEKIT_TOKEN")
	owner := os.Getenv("MASTER_IDENTITY")
	publisher := os.Getenv("PARTICIPANT_IDENTITY")
	roomName := os.Getenv("ROOM_NAME")
	display := os.Getenv("DISPLAY")
	if display == "" {
		display = ":99"
	}
	if livekitURL == "" || livekitToken == "" || owner == "" || publisher == "" || roomName == "" {
		log.Print("Missing input session configuration")
		return denied
	}
	handler, err := NewInputHandler(display, owner)
	if err != nil {
		log.Print("Could not read X display size")
		return 1
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	queue := newInputQueue()
	handler.xdotool.onTimeout = queue.invalidate
	var room *lksdk.Room
	// Drop packets during owner grace, on an old session or without the paired
	// publisher. Only the backend controls who may currently publish data.
	authorized := func(sender *lksdk.RemoteParticipant) bool {
		return sender != nil && ctx.Err() == nil && room.ConnectionState() == lksdk.ConnectionStateConnected &&
			room.Name() == roomName && room.LocalParticipant.Identity() == "input-"+publisher &&
			room.GetParticipantByIdentity(publisher) != nil && room.GetParticipantByIdentity(owner) == sender &&
			sender.Permissions().GetCanPublishData()
	}
	disconnected := make(chan lksdk.DisconnectionReason, 1)
	fieldRequests := make(chan func() bool, 1)
	room = lksdk.NewRoom(&lksdk.RoomCallback{
		OnParticipantDisconnected: func(participant *lksdk.RemoteParticipant) {
			if participant.Identity() == owner || participant.Identity() == publisher {
				queue.reset()
			}
		},
		OnReconnecting: queue.reset,
		OnDisconnectedWithReason: func(reason lksdk.DisconnectionReason) {
			select {
			case disconnected <- reason:
			default:
			}
		},
		ParticipantCallback: lksdk.ParticipantCallback{
			OnDataPacket: func(data lksdk.DataPacket, params lksdk.DataReceiveParams) {
				userData, ok := data.(*lksdk.UserDataPacket)
				if !ok || params.SenderIdentity != owner || params.Sender == nil {
					return
				}
				generation := queue.generation.Load()
				sid, helperSID := params.Sender.SID(), room.LocalParticipant.SID()
				if !matchesTopic(userData.Topic, sid, helperSID) || len(userData.Payload) > maxClipboardPacketBytes {
					return
				}
				current := func() bool {
					return generation == queue.generation.Load() && sid == params.Sender.SID() &&
						helperSID == room.LocalParticipant.SID() && authorized(params.Sender)
				}
				if !current() {
					return
				}
				if userData.Topic == healthTopic(sid, helperSID) {
					if validProbe(userData.Payload) {
						nonce := [16]byte(userData.Payload)
						queue.probe(generation, func() {
							if current() {
								_ = room.LocalParticipant.PublishDataPacket(lksdk.UserData(healthReply(nonce)),
									lksdk.WithDataPublishTopic(healthTopic(sid, helperSID)),
									lksdk.WithDataPublishReliable(true),
									lksdk.WithDataPublishDestination([]string{owner}),
								)
							}
						})
					}
					return
				}
				if userData.Topic == editableFieldsTopic {
					select {
					case fieldRequests <- current:
					default:
					}
					return
				}
				apply := func() {
					if reply := handler.handleInput(owner, userData.Payload, current); reply != nil && current() {
						payload, _ := json.Marshal(reply)
						if len(payload) > maxClipboardPacketBytes {
							reply.Text = nil
							reply.Error = clipboardTooLarge
							payload, _ = json.Marshal(reply)
						}
						if err := room.LocalParticipant.PublishDataPacket(lksdk.UserData(payload),
							lksdk.WithDataPublishTopic(clipboardTopic),
							lksdk.WithDataPublishReliable(true),
							lksdk.WithDataPublishDestination([]string{owner}),
						); err != nil {
							log.Print("Could not send clipboard reply")
						}
					}
				}
				if userData.Topic == "" {
					queue.offer(generation, apply)
					return
				}
				queue.enqueue(queuedInput{
					generation: generation,
					apply:      apply,
					binding:    userData.Topic,
					hover:      func() bool { return current() && handler.isHover(userData.Payload) },
				})
			},
		},
	})

	retry := os.Getenv("INPUT_RETRIES") != "0"
	if retry && !retryWindow(livekitToken, owner, publisher, roomName, time.Now()) {
		log.Print("Input retry unavailable for this startup grant")
		return denied
	}
	if retry && !pointerReady(ctx) {
		log.Print("Input retry stopped because pointer release could not be confirmed")
		return denied
	}
	joined := make(chan error, 1)
	go func() {
		joined <- room.JoinWithToken(livekitURL, livekitToken, lksdk.WithAutoSubscribe(false))
	}()
	select {
	case <-ctx.Done():
		return 0
	case reason := <-disconnected:
		return disconnectStatus(reason)
	case <-time.After(20 * time.Second):
		log.Print("Input join timed out")
		return transient
	case err := <-joined:
		if err != nil {
			select {
			case reason := <-disconnected:
				return disconnectStatus(reason)
			default:
				return connectStatus(err)
			}
		}
	}

	// Only a live, authorized owner can keep a newly restarted helper.
	// Existing SDK sessions may still resume through the normal owner grace.
	if retry {
		controller := room.GetParticipantByIdentity(owner)
		if controller == nil || !controller.Permissions().GetCanPublishData() {
			log.Print("Input retry stopped without a current controller")
			room.Disconnect()
			return denied
		}
	}

	log.Print("Input connected")
	go queue.run(ctx, handler.releaseHeldButton)
	go handler.publishEditableFields(ctx, room, fieldRequests)
	select {
	case <-ctx.Done():
		room.Disconnect()
		return 0
	case reason := <-disconnected:
		stop()
		handler.releaseHeldButton()
		return disconnectStatus(reason)
	}
}
