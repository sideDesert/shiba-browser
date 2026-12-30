package repository_test

import (
	"errors"
	"testing"

	"github.com/google/uuid"

	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestAdmissionDuringLastDeparture(t *testing.T) {
	ctx := t.Context()
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	calls := repository.NewCallRepository(pool)
	rooms := repository.NewChatroomRepository(pool)
	owner := testutil.CreateTestUser(t, pool, "Owner")
	peer := testutil.CreateTestUser(t, pool, "Peer")
	room := testutil.CreateTestChatroom(t, pool, owner.ID, "Screen")
	if err := rooms.AddMember(ctx, room.ID, peer.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	member, err := rooms.GetMember(ctx, room.ID, peer.ID)
	if err != nil {
		t.Fatal(err)
	}
	for range 5 {
		call := &models.Call{ChatroomID: room.ID, StartedBy: owner.ID, LiveKitRoom: uuid.NewString()}
		if err := calls.Create(ctx, call); err != nil {
			t.Fatal(err)
		}
		if _, err := calls.AddParticipant(ctx, call.ID, owner.ID); err != nil {
			t.Fatal(err)
		}
		id := uuid.New()
		next := repository.Admission{ID: &id}
		if _, err := calls.PrepareAdmission(ctx, room.ID, peer.ID, &next); err != nil {
			t.Fatal(err)
		}
		joined := make(chan error, 1)
		go func() {
			_, err := calls.AdmitParticipant(ctx, call.ID, member, next)
			joined <- err
		}()
		retired, err := calls.CloseIfEmpty(ctx, call.ID, &repository.Departure{UserID: owner.ID})
		joinErr := <-joined
		if err != nil {
			t.Fatal(err)
		}
		if joinErr == nil {
			if retired != "" {
				t.Fatal("ended a call with a newly admitted participant")
			}
			retired, err = calls.CloseIfEmpty(ctx, call.ID, &repository.Departure{UserID: peer.ID, AdmissionID: &id})
		} else if !errors.Is(joinErr, repository.ErrCallNotFound) {
			t.Fatal(joinErr)
		}
		if err != nil || retired != call.LiveKitRoom {
			t.Fatalf("last departure did not retire the call: %v", err)
		}
	}
}
