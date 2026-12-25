package main

import (
	"context"
	"encoding/json"
	"log"
	"os"
	"os/signal"
	"syscall"

	lksdk "github.com/livekit/server-sdk-go/v2"
)

func main() {
	log.SetFlags(log.LstdFlags | log.Lshortfile)

	livekitURL := os.Getenv("LIVEKIT_URL")
	livekitToken := os.Getenv("LIVEKIT_TOKEN")
	masterIdentity := os.Getenv("MASTER_IDENTITY")
	display := os.Getenv("DISPLAY")

	if display == "" {
		display = ":99"
	}

	if livekitURL == "" || livekitToken == "" {
		log.Fatal("LIVEKIT_URL and LIVEKIT_TOKEN environment variables are required")
	}

	if masterIdentity == "" {
		log.Fatal("MASTER_IDENTITY environment variable is required")
	}

	log.Printf("Starting input handler...")
	log.Printf("LiveKit URL: %s", livekitURL)
	log.Printf("Master Identity: %s", masterIdentity)
	log.Printf("Display: %s", display)

	handler, err := NewInputHandler(display, masterIdentity)
	if err != nil {
		log.Fatalf("Could not read X display size: %v", err)
	}

	var room *lksdk.Room
	fieldRequests := make(chan struct{}, 1)
	roomCallback := &lksdk.RoomCallback{
		OnParticipantDisconnected: func(participant *lksdk.RemoteParticipant) {
			if string(participant.Identity()) == masterIdentity {
				handler.releaseHeldButton()
			}
		},
		OnReconnecting: handler.releaseHeldButton,
		OnDisconnected: handler.releaseHeldButton,
		ParticipantCallback: lksdk.ParticipantCallback{
			OnDataPacket: func(data lksdk.DataPacket, params lksdk.DataReceiveParams) {
				if userData, ok := data.(*lksdk.UserDataPacket); ok {
					if userData.Topic == editableFieldsTopic {
						if string(params.SenderIdentity) == masterIdentity {
							select {
							case fieldRequests <- struct{}{}:
							default:
							}
						}
						return
					}
					if reply := handler.HandleInput(string(params.SenderIdentity), userData.Payload); reply != nil {
						payload, _ := json.Marshal(reply)
						if len(payload) > maxClipboardPacketBytes {
							reply.Text = nil
							reply.Error = clipboardTooLarge
							payload, _ = json.Marshal(reply)
						}
						if err := room.LocalParticipant.PublishDataPacket(lksdk.UserData(payload),
							lksdk.WithDataPublishTopic(clipboardTopic),
							lksdk.WithDataPublishReliable(true),
							lksdk.WithDataPublishDestination([]string{masterIdentity}),
						); err != nil {
							log.Printf("Could not send clipboard reply: %v", err)
						}
					}
				}
			},
		},
	}

	room = lksdk.NewRoom(roomCallback)
	if err := room.JoinWithToken(livekitURL, livekitToken, lksdk.WithAutoSubscribe(false)); err != nil {
		log.Fatalf("Failed to connect to room: %v", err)
	}
	defer room.Disconnect()

	log.Printf("Connected to LiveKit room: %s", room.Name())
	log.Printf("Waiting for input events from master...")

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go handler.publishEditableFields(ctx, room, fieldRequests)

	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)

	select {
	case sig := <-sigChan:
		log.Printf("Received signal: %v", sig)
	case <-ctx.Done():
	}

	log.Println("Input handler shutting down...")
}
