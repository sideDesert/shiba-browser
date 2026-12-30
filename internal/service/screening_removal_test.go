package service_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/testutil"
)

type screeningDisconnect struct {
	service.ScreeningPresence
	remove func(context.Context, string, string) error
}

func (d screeningDisconnect) RemoveParticipant(ctx context.Context, room, identity string) error {
	return d.remove(ctx, room, identity)
}

func TestScreeningMemberRemoval(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	ctx := context.Background()
	rooms := repository.NewChatroomRepository(pool)
	calls := repository.NewCallRepository(pool)
	for _, action := range []string{"ban", "kick", "leave", "plain leave"} {
		t.Run(action, func(t *testing.T) {
			testutil.CleanupDB(t, pool)
			host := testutil.CreateTestUser(t, pool, "Host")
			guest := testutil.CreateTestUser(t, pool, "Guest")
			room := testutil.CreateTestChatroom(t, pool, host.ID, "Club")
			if err := rooms.AddMember(ctx, room.ID, guest.ID, models.RoleMember); err != nil {
				t.Fatal(err)
			}
			call := &models.Call{ChatroomID: room.ID, StartedBy: host.ID, LiveKitRoom: "club"}
			if err := calls.Create(ctx, call); err != nil {
				t.Fatal(err)
			}
			if _, err := calls.AddParticipant(ctx, call.ID, guest.ID); err != nil {
				t.Fatal(err)
			}
			attempts := 0
			unavailable := errors.New("media unavailable")
			media := screeningDisconnect{remove: func(ctx context.Context, name, identity string) error {
				attempts++
				if name != call.LiveKitRoom || identity != guest.ID.String() {
					t.Fatalf("wrong disconnect: %s %s", name, identity)
				}
				deadline, ok := ctx.Deadline()
				if !ok || time.Until(deadline) > 10*time.Second || time.Until(deadline) < 9*time.Second {
					t.Fatalf("expected 10s deadline, got %v", deadline)
				}
				if attempts == 1 {
					return unavailable
				}
				return nil
			}}
			svc := service.NewChatroomService(rooms, calls, media)
			remove := svc.BanMember
			if action == "kick" {
				remove = svc.KickMember
			} else if action == "plain leave" {
				remove = func(ctx context.Context, roomID, userID, _ uuid.UUID) error {
					return svc.Leave(ctx, roomID, userID)
				}
			} else if action == "leave" {
				remove = func(ctx context.Context, roomID, userID, _ uuid.UUID) error {
					_, err := svc.LeaveWithReconciliation(ctx, roomID, userID)
					return err
				}
			}
			if err := remove(ctx, room.ID, guest.ID, host.ID); !errors.Is(err, unavailable) {
				t.Fatalf("expected media failure, got %v", err)
			}
			member, err := rooms.GetMember(ctx, room.ID, guest.ID)
			if err != nil || member.IsBanned {
				t.Fatalf("membership did not roll back: %v %v", member, err)
			}
			if active, err := calls.IsUserInCall(ctx, call.ID, guest.ID); err != nil || !active {
				t.Fatalf("participation did not roll back: %v %v", active, err)
			}
			if err := remove(ctx, room.ID, guest.ID, host.ID); err != nil {
				t.Fatal(err)
			}
			screens := service.NewCallService(calls, rooms, nil, nil, nil)
			if _, err := screens.GetActiveCall(ctx, room.ID, guest.ID); !errors.Is(err, service.ErrNotChatroomMember) {
				t.Fatalf("removed viewer can inspect screening: %v", err)
			}
			if _, err := screens.JoinCall(ctx, room.ID, guest.ID, nil); !errors.Is(err, service.ErrNotChatroomMember) && !errors.Is(err, repository.ErrUserBanned) {
				t.Fatalf("removed viewer can rejoin: %v", err)
			}
			member, err = rooms.GetMember(ctx, room.ID, guest.ID)
			if action != "ban" && !errors.Is(err, repository.ErrMemberNotFound) {
				t.Fatalf("departure failed: %v %v", member, err)
			}
			if action == "ban" && (err != nil || !member.IsBanned) {
				t.Fatalf("ban failed: %v %v", member, err)
			}
			if active, err := calls.IsUserInCall(ctx, call.ID, guest.ID); err != nil || active || attempts != 2 {
				t.Fatalf("disconnect: active=%v attempts=%d err=%v", active, attempts, err)
			}
		})
	}
}
