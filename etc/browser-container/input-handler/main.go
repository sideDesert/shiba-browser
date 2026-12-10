package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"

	lksdk "github.com/livekit/server-sdk-go/v2"
)

func main() {
	log.SetFlags(log.LstdFlags | log.Lshortfile)

	// Configuration from environment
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

	// Create input handler
	handler, err := NewInputHandler(display, masterIdentity)
	if err != nil {
		log.Fatalf("Could not read X display size: %v", err)
	}

	// Set up room callbacks
	roomCallback := &lksdk.RoomCallback{
		ParticipantCallback: lksdk.ParticipantCallback{
			OnDataPacket: func(data lksdk.DataPacket, params lksdk.DataReceiveParams) {
				// Handle user data packets (the type we expect for input events)
				if userData, ok := data.(*lksdk.UserDataPacket); ok {
					handler.HandleInput(string(params.SenderIdentity), userData.Payload)
				}
			},
		},
	}

	// Connect to LiveKit room using token directly
	room, err := lksdk.ConnectToRoomWithToken(livekitURL, livekitToken, roomCallback, lksdk.WithAutoSubscribe(false))
	if err != nil {
		log.Fatalf("Failed to connect to room: %v", err)
	}
	defer room.Disconnect()

	log.Printf("Connected to LiveKit room: %s", room.Name())
	log.Printf("Waiting for input events from master...")

	// Wait for shutdown signal
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)

	select {
	case sig := <-sigChan:
		log.Printf("Received signal: %v", sig)
	case <-ctx.Done():
	}

	log.Println("Input handler shutting down...")
}
